package cycle

import (
	"testing"
	"time"
)

func TestCycle(t *testing.T) {
	const before = "2026-12-10T00:00:00Z"
	start := "2026-12-11T00:00:00Z"
	const after = "2026-12-12T00:00:00Z"
	if Current(&start, before, after) || Current(nil, after, before) || !Current(&start, after, "") {
		t.Fatal("unexpected tracking across restore or late association")
	}
	for _, tc := range []struct {
		states []string
		want   bool
	}{
		{nil, false}, {[]string{"closed"}, false}, {[]string{"merged", "closed"}, true},
		{[]string{"merged", "draft"}, false}, {[]string{"merged", "open"}, false},
		{[]string{"merged", ""}, false}, {[]string{"merged", "merged"}, true},
	} {
		var w Work
		for _, s := range tc.states {
			w.Add(s, after)
		}
		if w.Finished(time.Time{}) != tc.want || w.Finished(Date(after).Add(time.Second)) {
			t.Errorf("states %v: %+v", tc.states, w)
		}
	}
}
