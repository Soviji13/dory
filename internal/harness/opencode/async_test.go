package opencode

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/migueel15/dory/internal/harness"
)

// The turn ends with the answer still in the inbox. Cancelling succeeds either
// way, so only the message with its id tells whether the agent took it.
func TestAsyncAnswerIsReconciledByID(t *testing.T) {
	for name, x := range map[string]struct {
		consumed bool
		want     harness.DeliveryStatus
	}{
		"taken between the inbox and the cancel": {true, harness.DeliveryAdmitted},
		"withdrawn":                              {false, harness.DeliveryNotAdmitted},
	} {
		s := &openCodeSession{session: "s", done: make(chan struct{})}
		cancelled := false
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch {
			case r.Method == http.MethodPost:
				close(s.done)
				_, _ = io.WriteString(w, `{"data":{}}`)
			case r.Method == http.MethodDelete:
				cancelled = true
				w.WriteHeader(http.StatusNoContent)
			case r.URL.Path == "/api/session/s/inbox" && !cancelled:
				_, _ = io.WriteString(w, `{"data":[{"id":"msg_d"}]}`)
			case r.URL.Path == "/api/session/s/inbox":
				_, _ = io.WriteString(w, `{"data":[]}`)
			case x.consumed && cancelled:
				_, _ = io.WriteString(w, `{"data":{}}`)
			default:
				w.WriteHeader(http.StatusNotFound)
			}
		}))
		s.api = &openCodeAPI{base: srv.URL}
		if got := s.DeliverAsyncAnswer(context.Background(), harness.AsyncAnswer{DeliveryID: "d", Text: "a"}); got != x.want {
			t.Errorf("%s: %v", name, got)
		}
		srv.Close()
	}
}
