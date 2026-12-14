package codex

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/migueel15/dory/internal/harness"
	"github.com/migueel15/dory/internal/harness/kit"
)

const asyncTool = "request_user_input_async"

const (
	asyncRole  = "async-question"
	replyOpen  = "<send_user_message_question_reply>"
	replyClose = "</send_user_message_question_reply>"
)

// asyncQuestions reads the structured questions of an item, if it has valid ones.
func asyncQuestions(item codexAppItem) []harness.Question {
	var in []struct {
		Title   string   `json:"title"`
		Options []string `json:"options"`
	}
	if item.Delivery != "async" || json.Unmarshal(item.Questions, &in) != nil {
		return nil
	}
	questions := make([]harness.Question, len(in))
	for i, q := range in {
		if strings.TrimSpace(q.Title) == "" {
			return nil
		}
		questions[i] = harness.Question{ID: questionID(item.ID, i), Question: q.Title}
		for _, o := range q.Options {
			questions[i].Options = append(questions[i].Options, harness.Option{Label: o})
		}
	}
	return questions
}

// historyQuestion rebuilds the card of a saved question. It takes the place of
// the tool call that asked it (same id) and is read only: history sends nothing.
func historyQuestion(item codexAppItem, text, at string, emit func(harness.Message)) {
	if questions := asyncQuestions(item); len(questions) > 0 {
		emit(harness.Message{ID: item.ID, Role: asyncRole, Code: "question.title", Text: text, Status: "history", CreatedAt: at,
			Params: map[string]any{"state": "history"},
			Tool:   &harness.ToolCall{Kind: "question", Name: "ask_user_async", Questions: questions}})
	}
}

// historyReply puts a saved reply on the card it answers, instead of showing
// its envelope. Without the card it reads as what the user wrote.
func historyReply(id, text, at string, emit func(harness.Message), out []harness.Message, index map[string]int) {
	body, ok := strings.CutSuffix(strings.TrimPrefix(strings.TrimSpace(text), replyOpen), replyClose)
	type reply struct {
		QuestionItemID string `json:"questionItemId"`
		Question       string `json:"question"`
		Answer         string `json:"answer"`
	}
	var replies []reply
	if body = strings.TrimSpace(body); strings.HasPrefix(body, "{") {
		body = "[" + body + "]"
	}
	if !ok || json.Unmarshal([]byte(body), &replies) != nil {
		emit(harness.Message{ID: id, Role: "user", Text: text, CreatedAt: at})
		return
	}
	var loose []string
	for _, x := range replies {
		var key []any
		_ = json.Unmarshal([]byte(x.QuestionItemID), &key)
		item, question := x.QuestionItemID, -1
		if len(key) == 3 {
			item, _ = key[1].(string)
			if n, ok := key[2].(float64); ok {
				question = int(n)
			}
		}
		i, found := index[item]
		if !found || out[i].Role != asyncRole {
			loose = append(loose, "> "+x.Question+"\n\n"+x.Answer)
			continue
		}
		m := out[i]
		tool := *m.Tool
		tool.Questions = slices.Clone(tool.Questions)
		answered := true
		for j := range tool.Questions {
			if j == question || question < 0 {
				tool.Questions[j].Answer = []string{x.Answer}
			}
			answered = answered && len(tool.Questions[j].Answer) > 0
		}
		m.Tool = &tool
		if answered {
			m.Status, m.Params = "delivered", map[string]any{"state": "delivered"}
		}
		emit(m)
	}
	if len(loose) > 0 {
		emit(harness.Message{ID: id, Role: "user", Text: strings.Join(loose, "\n\n"), CreatedAt: at})
	}
}

// asyncQuestion turns an agent message with delivery "async" and structured
// questions into a question card. Anything else stays ordinary text.
func (s *codexSession) asyncQuestion(item codexAppItem, emit func(harness.Event)) bool {
	if item.Type != "agentMessage" || item.Delivery != "async" {
		return false
	}
	if s.asked[item.ID] {
		return true
	}
	questions := asyncQuestions(item)
	if len(questions) == 0 {
		return false
	}
	s.asked[item.ID] = true
	delete(s.texts, item.ID)
	s.mu.Lock()
	turn := s.turnID
	s.mu.Unlock()
	emit(harness.AsyncQuestion{ItemID: s.turn.RunID + ":" + item.ID, SourceItemID: item.ID, ProviderTurnID: turn,
		Questions: questions, Meta: harness.ItemMeta{RunID: s.turn.RunID, CreatedAt: kit.Now()}})
	return true
}

// questionID is the identity Codex's own clients give each question of an item.
func questionID(item string, index int) string {
	id, _ := json.Marshal([]any{asyncTool, item, index})
	return string(id)
}

// nativeReply writes answers in the envelope Codex recognises as the reply to
// its own questions.
func nativeReply(a harness.AsyncAnswer) string {
	replies := make([]map[string]string, len(a.Questions))
	for i, q := range a.Questions {
		title := q.Question
		if len(title) > 512 {
			end := 512
			for !utf8.RuneStart(title[end]) {
				end--
			}
			title = title[:end]
		}
		replies[i] = map[string]string{"answer": strings.Join(q.Answer, ", "), "questionItemId": questionID(a.SourceItemID, i),
			"question": strings.NewReplacer("\n", " ", "\r", " ").Replace(title)}
	}
	body, _ := json.Marshal(replies)
	return fmt.Sprintf("<send_user_message_question_reply>\n%s\n</send_user_message_question_reply>", body)
}

// notSent says whether a refused call proves the input never reached the
// model: the steps before turn/start do not carry it, and turn/start itself
// only when the server rejected the request.
func notSent(method string, code int) bool {
	switch method {
	case "initialize", "thread/start", "thread/resume":
		return true
	case "turn/start":
		return code == -32600 || code == -32602
	}
	return false
}

// steerFailure reads a refused turn/steer the way Codex's own client does.
// Only an error that proves the input was not taken allows another way.
func steerFailure(code int, message string, data json.RawMessage) harness.DeliveryStatus {
	switch {
	case message == "no active turn to steer", strings.HasPrefix(message, "expected active turn id `"),
		strings.Contains(string(data), "activeTurnNotSteerable"):
		return harness.DeliveryNotAdmitted
	case code == -32602 || code == -32600:
		return harness.DeliveryRejected
	}
	return harness.DeliveryUnknown
}

// DeliverAsyncAnswer steers the running turn with the answer.
func (s *codexSession) DeliverAsyncAnswer(ctx context.Context, a harness.AsyncAnswer) harness.DeliveryStatus {
	text := a.Text
	if a.Native {
		text = nativeReply(a)
	}
	thread := s.proc.Get("thread")
	s.mu.Lock()
	turn := s.turnID
	if s.closed || thread == "" || turn == "" || (a.ProviderTurnID != "" && a.ProviderTurnID != turn) {
		s.mu.Unlock()
		return harness.DeliveryNotAdmitted
	}
	s.next++
	id := s.next
	ack := make(chan harness.DeliveryStatus, 1)
	s.steers[id] = ack
	s.mu.Unlock()
	err := s.write(map[string]any{"jsonrpc": "2.0", "id": id, "method": "turn/steer", "params": map[string]any{
		"threadId": thread, "expectedTurnId": turn,
		"input": []any{map[string]any{"type": "text", "text": text, "text_elements": []any{}}}}})
	if err != nil {
		s.mu.Lock()
		delete(s.steers, id)
		s.mu.Unlock()
		// A failed write may have sent part of the line.
		return harness.DeliveryUnknown
	}
	select {
	case status := <-ack:
		return status
	case <-ctx.Done():
		return harness.DeliveryUnknown
	}
}
