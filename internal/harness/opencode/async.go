package opencode

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/migueel15/dory/internal/harness"
)

// DeliverAsyncAnswer puts the answer in the session's inbox to be steered into
// the running execution. Delivered items move from the inbox to the messages of
// the session, and cancelling one that is gone does nothing: admission is read
// from the message with its id, never from the inbox or the cancel alone.
func (s *openCodeSession) DeliverAsyncAnswer(ctx context.Context, a harness.AsyncAnswer) harness.DeliveryStatus {
	s.mu.Lock()
	session := s.session
	s.mu.Unlock()
	select {
	case <-s.done:
		return harness.DeliveryNotAdmitted
	default:
	}
	if session == "" {
		return harness.DeliveryNotAdmitted
	}
	base := "/api/session/" + session
	id := "msg_" + a.DeliveryID
	request := func(method, path string, body, out any) error {
		ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
		return s.api.do(ctx, method, path, body, out)
	}
	status := func(err error) int {
		var e *openCodeStatus
		if errors.As(err, &e) {
			return e.code
		}
		return 0
	}
	// resume false: it never starts an execution of its own.
	if err := request("POST", base+"/prompt", map[string]any{"id": id, "text": a.Text, "delivery": "steer", "resume": false}, nil); err != nil {
		switch status(err) {
		case http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden:
			return harness.DeliveryRejected
		case http.StatusNotFound:
			return harness.DeliveryNotAdmitted
		}
		return harness.DeliveryUnknown
	}
	pending := func() (bool, error) {
		var res struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		err := request("GET", base+"/inbox", nil, &res)
		for _, x := range res.Data {
			if x.ID == id {
				return true, err
			}
		}
		return false, err
	}
	// taken is known only when the server says yes or "no such message".
	taken := func() (yes, known bool) {
		err := request("GET", base+"/message/"+id, nil, nil)
		return err == nil, err == nil || status(err) == http.StatusNotFound
	}
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		ended := false
		select {
		case <-ctx.Done():
			return harness.DeliveryUnknown
		case <-s.done:
			ended = true
		case <-tick.C:
		}
		waiting, err := pending()
		if err == nil && !waiting {
			if yes, _ := taken(); yes {
				return harness.DeliveryAdmitted
			}
		}
		if !ended {
			continue
		}
		cancelled := err == nil && waiting && request("DELETE", base+"/inbox/"+id, nil, nil) == nil
		yes, known := taken()
		switch {
		case yes:
			return harness.DeliveryAdmitted
		case cancelled && known:
			if still, err := pending(); err == nil && !still {
				return harness.DeliveryNotAdmitted
			}
		}
		return harness.DeliveryUnknown
	}
}
