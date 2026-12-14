package codex

import (
	"testing"

	"github.com/migueel15/dory/internal/harness"
)

func TestAsyncAgentMessageBecomesAQuestion(t *testing.T) {
	s := newCodexSession(harness.Turn{RunID: "r1"}, &buffer{})
	var events []harness.Event
	emit := func(e harness.Event) { events = append(events, e) }
	line := []byte(`{"method":"item/completed","params":{"item":{"type":"agentMessage","id":"call_60fps","delivery":"async","text":"¿Qué vía prefieres?\n- 1080p\n- 1440p","questions":[{"title":"¿Qué vía prefieres?","options":["1080p","1440p"]}]}}}`)
	s.handle(line, emit)
	s.handle(line, emit)
	if len(events) != 1 {
		t.Fatalf("events: %+v", events)
	}
	q, ok := events[0].(harness.AsyncQuestion)
	if !ok || q.ItemID != "r1:call_60fps" || len(q.Questions[0].Options) != 2 {
		t.Fatalf("question: %+v", events[0])
	}
	events = nil
	s.handle([]byte(`{"method":"item/completed","params":{"item":{"type":"agentMessage","id":"m2","delivery":"async","text":"Aviso"}}}`), emit)
	if len(events) != 1 {
		t.Fatalf("plain: %+v", events)
	}
	if _, ok := events[0].(harness.TextDone); !ok {
		t.Fatalf("plain text changed: %T", events[0])
	}
}
