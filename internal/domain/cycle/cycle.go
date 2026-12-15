// Package cycle separates references from work tracked since the last restore.
package cycle

import "time"

func Date(s string) time.Time {
	t, _ := time.Parse(time.RFC3339Nano, s)
	return t
}

func Current(start *string, linked, finished string) bool {
	at := Date(linked)
	if start != nil && !at.After(Date(*start)) {
		return false
	}
	return finished == "" || !Date(finished).Before(at)
}

type Work struct {
	Pending, Merged bool
	LastFinish      time.Time
}

func (w *Work) Add(state, finished string) {
	at := Date(finished)
	if at.IsZero() || (state != "merged" && state != "closed") {
		w.Pending = true
		return
	}
	w.Merged = w.Merged || state == "merged"
	if at.After(w.LastFinish) {
		w.LastFinish = at
	}
}

func (w Work) Finished(lastUser time.Time) bool {
	return w.Merged && !w.Pending && w.LastFinish.After(lastUser)
}
