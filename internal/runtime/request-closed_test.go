package runtime

import (
	"context"
	"errors"
	"testing"

	"github.com/migueel15/dory/internal/data"
	"github.com/migueel15/dory/internal/harness"
)

// closer opens a request and lets the test drive what follows.
type closer struct {
	asker
	events  chan Event
	respond func(string, [][]string) error
}

func (c closer) Start(context.Context, Turn) (Session, error) {
	c.events <- harness.RequestOpened{Request: Request{ID: "req-1", Kind: "question", Questions: []Question{{Question: "¿Buscar?"}}}}
	return adapt(c.events, c.respond), nil
}

func startCloser(t *testing.T, respond func(string, [][]string) error) (*Manager, *data.Store, chan Event, string) {
	t.Helper()
	ctx := context.Background()
	m, store := manager(t, 0)
	events := make(chan Event, 8)
	m.registry.Register(closer{events: events, respond: respond})
	th, _ := registerTestThread(ctx, m, data.Thread{Provider: "asker"})
	if err := m.Send(ctx, th.ID, "busca"); err != nil {
		t.Fatal(err)
	}
	wait(t, store, th.ID, "waiting")
	t.Cleanup(func() {
		events <- harness.TurnEnded{Reason: harness.Completed}
		close(events)
		wait(t, store, th.ID, "idle")
	})
	return m, store, events, th.ID
}

func TestManagerDropsRequestClosedByHarness(t *testing.T) {
	ctx := context.Background()
	m, store, events, id := startCloser(t, nil)
	events <- harness.RequestClosed{ID: "req-1"}
	wait(t, store, id, "working")
	if reqs, err := m.Requests(ctx, id); err != nil || len(reqs) != 0 {
		t.Fatalf("requests left: %+v %v", reqs, err)
	}
	if err := m.Answer(ctx, id, "req-1", nil); !errors.Is(err, ErrNoRequest) {
		t.Fatalf("closed request: %v", err)
	}
}

func TestManagerKeepsRequestOnTransientFailure(t *testing.T) {
	ctx := context.Background()
	fail := errors.New("connection reset")
	m, store, _, id := startCloser(t, func(string, [][]string) error {
		err := fail
		fail = ErrNoRequest
		return err
	})
	if err := m.Answer(ctx, id, "req-1", nil); err == nil || errors.Is(err, ErrNoRequest) {
		t.Fatalf("transient failure: %v", err)
	}
	if reqs, _ := m.Requests(ctx, id); len(reqs) != 1 {
		t.Fatalf("the request must stay: %+v", reqs)
	}
	// The harness lost it: the card goes and the client is told.
	if err := m.Answer(ctx, id, "req-1", nil); !errors.Is(err, ErrNoRequest) {
		t.Fatalf("gone request: %v", err)
	}
	wait(t, store, id, "working")
	if reqs, _ := m.Requests(ctx, id); len(reqs) != 0 {
		t.Fatalf("requests left: %+v", reqs)
	}
}
