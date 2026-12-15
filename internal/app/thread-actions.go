package app

import (
	"context"
	"errors"
	"log"
	"strings"

	"github.com/migueel15/dory/internal/apperr"
	"github.com/migueel15/dory/internal/data"
	"github.com/migueel15/dory/internal/domain/threadmode"
	"github.com/migueel15/dory/internal/mesh/peerapi"
	"github.com/migueel15/dory/internal/runtime"
	"github.com/migueel15/dory/internal/workspace"
)

// Spawn registers the delegation on the parent's node before starting the child.
func (s *Threads) Spawn(ctx context.Context, parentID string, in CreateThread) (data.Thread, runtime.Delegation, error) {
	var delegation runtime.Delegation
	parent, err := s.Store.Thread(ctx, parentID)
	if err != nil {
		return data.Thread{}, delegation, err
	}
	prompt := in.Text
	if strings.TrimSpace(prompt) == "" {
		return data.Thread{}, delegation, data.ErrInvalid.Msgf("the subagent needs a prompt")
	}
	if err := s.Runtime.CanSpawn(ctx, parent); err != nil {
		return data.Thread{}, delegation, err
	}
	if in.Node == "" {
		in.Node = parent.NodeID
	}
	if in.ProjectID == nil {
		in.ProjectID = parent.ProjectID
	}
	if in.TaskID == nil {
		in.TaskID = parent.TaskID
	}
	if in.Title == "" {
		in.Title = shortTitle(prompt)
	}
	in.ParentID, in.Inherit, in.Text = &parent.ID, &parent, ""
	child, err := s.Create(ctx, in)
	if err != nil {
		return child, delegation, err
	}
	if child.Title == "" {
		child.Title = in.Title
	}
	delegation, err = s.Runtime.RecordDelegation(ctx, parent.ID, child.ID, child.NodeID, child.Title)
	if err != nil {
		return child, delegation, createdError(child, err)
	}
	return child, delegation, s.sendInitial(ctx, child, prompt, nil)
}

// Adopt registers a conversation already running in an external harness.
func (s *Threads) Adopt(ctx context.Context, e runtime.External, projectID *string) (data.Thread, error) {
	t := data.Thread{ID: data.NewThreadID(), NodeID: s.Node, ProjectID: projectID, Provider: e.Provider, Title: e.Title, Branch: e.Branch}
	return s.Runtime.RegisterExternal(ctx, t, e)
}

type ArchiveOptions struct {
	KeepWorktree bool
	// StrictInterrupt returns the error of stopping a running turn instead of
	// ignoring it, so a group archival reports which child could not be
	// stopped. It interrupts once, never twice.
	StrictInterrupt bool
	// ForceRemoveWorktree removes the thread's worktree even when
	// RemoveWorktreeOnArchive is disabled or the worktree is dirty (used by
	// explicit permanent deletion when the user confirms removing it).
	ForceRemoveWorktree bool
}

// Archive stops the thread on its owner and removes its clean worktree when
// configured. A dirty or shared worktree is left available for later use.
func (s *Threads) Archive(ctx context.Context, id string, opts ArchiveOptions) error {
	t, err := s.Store.Thread(ctx, id)
	if err != nil {
		return err
	}
	if t.NodeID != s.Node {
		if s.Peers == nil {
			return apperr.New(apperr.NodeOffline, "the node that runs this thread is not connected").With("thread", true)
		}
		return s.Peers.ArchiveThread(ctx, t.NodeID, id, opts.KeepWorktree)
	}
	if opts.StrictInterrupt {
		if err := s.Runtime.Interrupt(ctx, id); err != nil {
			return err
		}
	} else {
		_ = s.Runtime.Interrupt(ctx, id)
	}
	if err := s.Store.ArchiveThread(ctx, id); err != nil {
		return err
	}
	s.afterArchive(ctx, id, opts)
	return nil
}

// afterArchive is shared by manual and conditional, idle-only archival.
func (s *Threads) afterArchive(ctx context.Context, id string, opts ArchiveOptions) {
	removeWorktree := !opts.KeepWorktree && (opts.ForceRemoveWorktree || s.Settings.ThreadSettings().RemoveWorktreeOnArchive)
	forceRemove := opts.ForceRemoveWorktree
	bg := context.WithoutCancel(ctx)
	go func() {
		s.Runtime.CloseThread(id)
		s.Runtime.DropSnapshots(bg, id)
		if removeWorktree {
			if err := s.Runtime.Remove(bg, id, forceRemove); err != nil && !errors.Is(err, workspace.ErrDirtyWorktree) && !errors.Is(err, runtime.ErrNotFound) {
				log.Printf("threads: remove worktree on archive %s: %v", id, err)
			}
		}
	}()
}

// Delete permanently removes a thread (and its subagents) from the database
// across all nodes, stopping any active turns and optionally deleting its
// worktree in the background.
func (s *Threads) Delete(ctx context.Context, id string, keepWorktree bool) error {
	t, err := s.Store.ThreadIncludingArchived(ctx, id)
	if err != nil {
		return err
	}
	children, err := s.Store.ChildThreads(ctx, id, true)
	if err != nil {
		return err
	}
	ids := make([]string, 0, len(children)+1)
	for _, child := range children {
		if child.ArchivedAt == nil {
			_ = s.Archive(ctx, child.ID, ArchiveOptions{KeepWorktree: true})
		}
		ids = append(ids, child.ID)
	}
	if t.ArchivedAt == nil {
		if err := s.Archive(ctx, t.ID, ArchiveOptions{KeepWorktree: keepWorktree, ForceRemoveWorktree: !keepWorktree}); err != nil {
			return err
		}
	} else if !keepWorktree && t.NodeID == s.Node {
		bg := context.WithoutCancel(ctx)
		go func() {
			if err := s.Runtime.Remove(bg, t.ID, true); err != nil && !errors.Is(err, runtime.ErrNotFound) {
				log.Printf("threads: remove worktree on delete %s: %v", t.ID, err)
			}
		}()
	}
	ids = append(ids, t.ID)
	return s.Store.PurgeThreads(ctx, ids)
}

// MoveProject assigns a project (and its workspace/worktree when the project
// has a repository or folder) to a standalone code thread that does not yet
// belong to any project or branch.
func (s *Threads) MoveProject(ctx context.Context, id, projectID string) (data.Thread, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return data.Thread{}, data.ErrInvalid.Msgf("project_id is required")
	}
	t, err := s.Store.Thread(ctx, id)
	if err != nil {
		return data.Thread{}, err
	}
	if t.NodeID != s.Node {
		return data.Thread{}, apperr.New(apperr.NodeOffline, "the thread must be moved on its owner node").With("thread", true)
	}
	if threadmode.Of(t.Mode) != threadmode.Code {
		return data.Thread{}, data.ErrInvalid.Msgf("a chat thread cannot be moved to a project")
	}
	if (t.ProjectID != nil && *t.ProjectID != "") || t.Branch != "" {
		return data.Thread{}, data.ErrInvalid.Msgf("the thread already belongs to a project or has a worktree")
	}
	if s.Runtime.Running(id) {
		return data.Thread{}, apperr.New(apperr.Busy, "wait for the running turn to finish before moving the thread")
	}
	repositoryID, repo, err := RepositoryCheckout(ctx, s.Store, &projectID, "")
	if err != nil {
		return data.Thread{}, err
	}
	defaults := s.Settings.ThreadSettings()
	t.ProjectID = &projectID
	in := CreateThread{CreateThreadRequest: peerapi.CreateThreadRequest{ProjectID: &projectID, RepositoryID: repositoryID, Title: t.Title}}
	var prepared preparedWorkspace
	if repositoryID == "" && repo != "" {
		prepared, err = s.prepareFolder(ctx, &t, in, repo, defaults)
	} else if repo != "" {
		prepared, err = s.prepareWorkspace(ctx, &t, in, repo, defaults)
	}
	if err != nil {
		return data.Thread{}, err
	}
	if prepared.dir != "" {
		if err := s.Runtime.RebindWorkspace(ctx, t.ID, t.Provider, prepared.dir, prepared.base); err != nil {
			return data.Thread{}, errors.Join(err, s.undoWorkspace(ctx, prepared))
		}
	}
	fields := data.Fields{"project_id": projectID}
	if t.Branch != "" {
		fields["branch"] = t.Branch
	}
	updated, err := s.Store.PatchThread(ctx, t.ID, fields)
	if err != nil {
		return data.Thread{}, errors.Join(err, s.undoWorkspace(ctx, prepared))
	}
	return updated, nil
}

// ContinueInProject creates a new thread in projectID inheriting the model and
// settings of id and linking it via OriginID, leaving the original thread and
// its worktree untouched.
func (s *Threads) ContinueInProject(ctx context.Context, id, projectID string) (data.Thread, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return data.Thread{}, data.ErrInvalid.Msgf("project_id is required")
	}
	src, err := s.Store.Thread(ctx, id)
	if err != nil {
		return data.Thread{}, err
	}
	in := CreateThread{
		Node: src.NodeID,
		CreateThreadRequest: peerapi.CreateThreadRequest{
			ProjectID: &projectID,
			OriginID:  &src.ID,
			Title:     src.Title,
			Mode:      string(threadmode.Code),
		},
	}
	in.Inherit = &src
	return s.Create(ctx, in)
}
