package opencode

import (
	"context"
	"slices"
	"time"

	"github.com/migueel15/dory/internal/harness"
)

// DeliverAsyncAnswer puts the answer in the session's inbox to be steered into
// the running execution. It reports admission only once the agent took it:
// an item still waiting when the turn ends is withdrawn, so it cannot run on
// its own later.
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
	// resume false: it never starts an execution of its own.
	if err := request("POST", base+"/prompt", map[string]any{"id": id, "text": a.Text, "delivery": "steer", "resume": false}, nil); err != nil {
		return harness.DeliveryUnknown
	}
	waiting := func() (bool, error) {
		var res struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		err := request("GET", base+"/inbox", nil, &res)
		return slices.ContainsFunc(res.Data, func(x struct {
			ID string `json:"id"`
		}) bool {
			return x.ID == id
		}), err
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
		if pending, err := waiting(); err == nil && !pending {
			return harness.DeliveryAdmitted
		}
		if ended {
			if request("DELETE", base+"/inbox/"+id, nil, nil) == nil {
				return harness.DeliveryNotAdmitted
			}
			// Not found: the agent may have taken it meanwhile.
			if pending, err := waiting(); err == nil && !pending {
				return harness.DeliveryAdmitted
			}
			return harness.DeliveryUnknown
		}
	}
}
