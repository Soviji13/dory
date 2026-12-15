package opencode

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/migueel15/dory/internal/harness"
)

func TestFormClosedByServer(t *testing.T) {
	for _, kind := range []string{"form.replied", "form.cancelled"} {
		var got []harness.Event
		newOpenCodeEvents("r1").handle("ses_1", []byte(`{"type":"`+kind+`","data":{"id":"frm_1","sessionID":"ses_1"}}`),
			func(e harness.Event) { got = append(got, e) })
		if want := []harness.Event{harness.RequestClosed{ID: "frm_1"}}; !reflect.DeepEqual(got, want) {
			t.Fatalf("%s: %+v", kind, got)
		}
	}
}

func TestRespondForm(t *testing.T) {
	var calls []string
	codes := []int{http.StatusBadGateway, http.StatusNoContent, http.StatusNoContent, http.StatusConflict}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls = append(calls, r.Method+" "+r.URL.Path)
		w.WriteHeader(codes[len(calls)-1])
	}))
	defer srv.Close()
	form := openCodeForm{fields: []openCodeField{{Key: "q0", Type: "string"}}}
	s := &openCodeSession{api: &openCodeAPI{base: srv.URL}, session: "ses_1", forms: map[string]openCodeForm{"a": form, "b": form, "c": form}}
	yes := [][]string{{"Yes"}}
	if err := s.Respond("a", yes); err == nil || errors.Is(err, harness.ErrNoRequest) {
		t.Fatalf("transient failure: %v", err)
	}
	if err := s.Respond("a", yes); err != nil {
		t.Fatalf("retry: %v", err)
	}
	if err := s.Respond("b", [][]string{{}}); err != nil {
		t.Fatalf("cancel: %v", err)
	}
	if err := s.Respond("c", yes); !errors.Is(err, harness.ErrNoRequest) {
		t.Fatalf("settled form: %v", err)
	}
	want := []string{"POST /api/session/ses_1/form/a/reply", "POST /api/session/ses_1/form/a/reply",
		"DELETE /api/session/ses_1/form/b", "POST /api/session/ses_1/form/c/reply"}
	if !reflect.DeepEqual(calls, want) || len(s.forms) != 0 {
		t.Fatalf("calls = %v, forms = %v", calls, s.forms)
	}
}
