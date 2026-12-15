package app

import (
	"context"
	"log"
	"time"

	"github.com/migueel15/dory/internal/data"
	"github.com/migueel15/dory/internal/domain/cycle"
)

// Schedule on the service lifetime, even when the HTTP response is already sent.
func (a *Tasks) FinishSoon(ctx context.Context) {
	if a.ArchiveOnFinish == nil || !a.ArchiveOnFinish() {
		return
	}
	a.finishSoon.call(150*time.Millisecond, func() { a.Finish(context.WithoutCancel(ctx)) })
}

func (a *Tasks) Finish(ctx context.Context) {
	if a.ArchiveOnFinish == nil || !a.ArchiveOnFinish() {
		return
	}
	if err := a.visitFinished(ctx, false, func(t data.Thread) error {
		if !a.ArchiveOnFinish() || a.Threads.Runtime.Running(t.ID) {
			return nil
		}
		_, err := a.Store.Threads().PatchIf(ctx, t.ID, t.UpdatedAt, data.Fields{"archived_at": time.Now().UTC().Format(time.RFC3339Nano)})
		if err == nil {
			a.Threads.afterArchive(ctx, t.ID, ArchiveOptions{})
		}
		return err
	}); err != nil {
		log.Printf("autoarchive: %v", err)
	}
}

// Both cleanup paths use the same local owner, activity and PR checks.
func (a *Tasks) visitFinished(ctx context.Context, archived bool, visit func(data.Thread) error) error {
	a.finishing.Lock()
	defer a.finishing.Unlock()
	if a.Threads == nil || a.Threads.Runtime == nil {
		return nil
	}
	threads, err := a.Store.Threads().ListAll(ctx, data.Filter{IncludeArchived: archived, Fields: map[string]any{"node_id": a.Node}})
	if err != nil {
		return err
	}
	names, err := a.repositoryNames(ctx)
	if err != nil {
		return err
	}
	pulls, err := a.cachedPulls(ctx)
	if err != nil {
		return err
	}
	links, err := a.Store.ThreadPulls().ListAll(ctx, data.Filter{})
	if err != nil {
		return err
	}
	byID := map[string][]data.ThreadPull{}
	for _, p := range links {
		byID[p.ThreadID] = append(byID[p.ThreadID], p)
	}
	for _, t := range threads {
		if t.NodeID != a.Node || t.Status != "idle" || t.StateStale {
			continue
		}
		var work cycle.Work
		for _, link := range byID[t.ID] {
			p := pulls[pullNumberKey(names[link.RepositoryID], link.Number)]
			if cycle.Current(t.CycleStartedAt, link.CreatedAt, p.finished) {
				work.Add(p.state, p.finished)
			}
		}
		if !work.Finished(time.Time{}) {
			continue
		}
		var last string
		if err := a.Store.LocalDB().QueryRowContext(ctx, `SELECT COALESCE((SELECT created_at FROM thread_messages WHERE thread_id=? AND role='user' ORDER BY seq DESC LIMIT 1),'')`, t.ID).Scan(&last); err != nil {
			return err
		}
		if (last != "" && cycle.Date(last).IsZero()) || !work.Finished(cycle.Date(last)) || a.Threads.Runtime.Running(t.ID) {
			continue
		}
		if a.BusyServices != nil && a.BusyServices(t.ID) {
			continue
		}
		// Drop a stale decision if another PR was linked while we were checking activity.
		fresh, err := a.Store.ThreadPulls().ListByThread(ctx, t.ID)
		if err != nil {
			return err
		}
		if len(fresh) != len(byID[t.ID]) {
			continue
		}
		versions := map[pullKey]string{}
		for _, p := range fresh {
			versions[pullNumberKey(p.RepositoryID, p.Number)] = p.UpdatedAt
		}
		stale := false
		for _, p := range byID[t.ID] {
			if versions[pullNumberKey(p.RepositoryID, p.Number)] != p.UpdatedAt {
				stale = true
				break
			}
		}
		if stale {
			continue
		}
		if err := visit(t); err != nil {
			log.Printf("finish thread %s: %v", t.ID, err)
		}
	}
	return nil
}
