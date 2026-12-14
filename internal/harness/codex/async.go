package codex

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/migueel15/dory/internal/harness"
	"github.com/migueel15/dory/internal/harness/kit"
)

const asyncTool = "request_user_input_async"

// asyncQuestion turns an agent message with delivery "async" and structured
// questions into a question card. Anything else stays ordinary text.
func (s *codexSession) asyncQuestion(item codexAppItem, emit func(harness.Event)) bool {
	if item.Type != "agentMessage" || item.Delivery != "async" {
		return false
	}
	if s.asked[item.ID] {
		return true
	}
	var in []struct {
		Title   string   `json:"title"`
		Options []string `json:"options"`
	}
	if json.Unmarshal(item.Questions, &in) != nil || len(in) == 0 {
		return false
	}
	questions := make([]harness.Question, len(in))
	for i, q := range in {
		if strings.TrimSpace(q.Title) == "" {
			return false
		}
		questions[i] = harness.Question{ID: questionID(item.ID, i), Question: q.Title}
		for _, o := range q.Options {
			questions[i].Options = append(questions[i].Options, harness.Option{Label: o})
		}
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
