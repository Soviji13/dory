package app

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"

	"github.com/migueel15/dory/internal/data"
)

// Only use a standalone creation result for attribution. Other commands
// merely wake the GitHub watcher, which remains the source of PR state.
var pullMutation = regexp.MustCompile(`(?:^|[;&|\n])\s*(?:git\s+push|gh\s+pr\s+(create|ready|merge|close|reopen|edit))(?:\s|$)`)
var createdPull = regexp.MustCompile(`(?m)^\s*https://github\.com/([a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+)/pull/([1-9][0-9]*)/?\s*$`)

func (a *Tasks) ObservePullCommand(ctx context.Context, threadID, command, output string, kick func()) error {
	actions := pullMutation.FindAllStringSubmatch(command, -1)
	if len(actions) == 0 {
		return nil
	}
	defer kick()
	create := false
	for _, action := range actions {
		if action[1] == "create" {
			create = true
		}
	}
	if !create {
		return nil
	}
	matches := createdPull.FindAllStringSubmatch(output, 2)
	if len(matches) != 1 {
		return nil
	}
	match := matches[0]
	number, err := strconv.ParseInt(match[2], 10, 64)
	if err != nil {
		return err
	}
	repo, err := a.repositoryByName(ctx, match[1])
	if err != nil {
		return err
	}
	th, err := a.Store.Threads().Get(ctx, threadID)
	if err != nil {
		return err
	}
	if th.ProjectID == nil || *th.ProjectID != repo.ProjectID {
		return nil
	}
	links := a.Store.ThreadPulls()
	id := fmt.Sprintf("%s/%s/%d", threadID, repo.ID, number)
	current, err := links.Get(ctx, id)
	switch {
	case errors.Is(err, data.ErrNotFound):
		// Create cannot revive an archived link, even if a manual unlink raced this event.
		_, err = links.Create(ctx, data.ThreadPull{ThreadID: threadID, RepositoryID: repo.ID, Number: number, LinkedBy: "agent"})
		if errors.Is(err, data.ErrConflict) {
			return nil
		}
	case err != nil:
		return err
	case current.LinkedBy == "branch":
		_, err = links.PatchIf(ctx, id, current.UpdatedAt, data.Fields{"linked_by": "agent"})
	default:
		return nil
	}
	return err
}
