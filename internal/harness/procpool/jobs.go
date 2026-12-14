package procpool

import (
	"context"
	"crypto/rand"
	"errors"
	"io"
	"os"
	"strings"
	"time"

	"github.com/migueel15/dory/internal/apperr"
	"github.com/migueel15/dory/internal/cmdexec"
	"github.com/migueel15/dory/internal/terminal"
)

// Job is a harness command started from the interface, such as a login that
// prints a URL and a code and waits for the browser.
type Job struct {
	ID          string    `json:"id"`
	Provider    string    `json:"provider"`
	Kind        string    `json:"kind"`
	Output      string    `json:"output"`
	Done        bool      `json:"done"`
	Error       string    `json:"error,omitempty"`
	Started     time.Time `json:"started"`
	AcceptsCode bool      `json:"accepts_code"`
	Interactive bool      `json:"interactive,omitempty"`
	console     terminal.PTY
	input       *os.File
}

type jobOutput struct {
	pool *Pool
	j    *Job
}

func (w jobOutput) Write(p []byte) (int, error) {
	w.pool.jobsMu.Lock()
	defer w.pool.jobsMu.Unlock()
	if w.j.Interactive && w.j.Done {
		return len(p), nil
	}
	if w.j.Interactive && len(w.j.Output) >= 64<<10 {
		w.j.Output = w.j.Output[len(w.j.Output)-(32<<10):]
	}
	if len(w.j.Output) < 64<<10 {
		w.j.Output += string(p)
	}
	return len(p), nil
}

// StartJob runs the login, update or install command of a provider in the background.
func (p *Pool) StartJob(provider, kind string, args, env []string, acceptsCode, interactive bool, finished func()) (*Job, error) {
	if len(args) == 0 {
		return nil, errors.New("missing command for " + kind)
	}
	// Serialize starts so two clients cannot race to install or log in.
	p.jobsMu.Lock()
	defer p.jobsMu.Unlock()
	for _, current := range p.jobs {
		if current.Provider != provider || current.Done {
			continue
		}
		if current.Kind != kind {
			return nil, errors.New("another provider operation is in progress")
		}
		snapshot := *current
		return &snapshot, nil
	}
	j := &Job{ID: strings.ToLower(rand.Text()), Provider: provider, Kind: kind, Started: time.Now()}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	var wait func() error
	if interactive {
		console, err := terminal.StartProgram(args, 80, 24)
		if err != nil {
			cancel()
			return nil, err
		}
		j.Interactive, j.console = true, console
		go io.Copy(jobOutput{p, j}, console)
		stop := context.AfterFunc(ctx, func() { console.Close() })
		wait = func() error {
			err := console.Wait()
			if stop() {
				console.Close()
			}
			return err
		}
	} else {
		cmd, err := p.startCommand(ctx, j, args, env, acceptsCode)
		if err != nil {
			cancel()
			return nil, err
		}
		wait = cmd
	}
	p.jobs[j.ID] = j
	snapshot := *j
	go func() {
		defer cancel()
		err := wait()
		// A client observing Done must see a fresh session on its next read.
		if finished != nil {
			finished()
		}
		p.jobsMu.Lock()
		j.Done = true
		if j.Interactive {
			j.console = nil
			j.Output = ""
		}
		j.AcceptsCode = false
		if j.input != nil {
			j.input.Close()
			j.input = nil
		}
		if err != nil {
			j.Error = err.Error()
		}
		p.jobsMu.Unlock()
	}()
	return &snapshot, nil
}

var ErrJobInputClosed = apperr.New(apperr.JobInputClosed, "the login attempt no longer accepts codes")

// SubmitLoginCode writes a single authorization code to the active CLI.
func (p *Pool) SubmitLoginCode(id, code string) error {
	p.jobsMu.Lock()
	defer p.jobsMu.Unlock()
	j, ok := p.jobs[id]
	if !ok {
		return apperr.New(apperr.NotFound, "job not found")
	}
	if !j.AcceptsCode || j.input == nil {
		return ErrJobInputClosed
	}
	j.AcceptsCode = false
	if _, err := j.input.WriteString(code + "\n"); err != nil {
		return ErrJobInputClosed
	}
	return nil
}

// JobState returns a copy of a job.
func (p *Pool) JobState(id string) (Job, bool) {
	p.jobsMu.Lock()
	defer p.jobsMu.Unlock()
	j, ok := p.jobs[id]
	if !ok {
		return Job{}, false
	}
	return *j, true
}

func (p *Pool) startCommand(ctx context.Context, j *Job, args, env []string, acceptsCode bool) (func() error, error) {
	cmd := cmdexec.CommandContext(ctx, args[0], args[1:]...)
	cmd.Env = env
	if acceptsCode {
		reader, writer, err := os.Pipe()
		if err != nil {
			return nil, err
		}
		defer reader.Close()
		cmd.Stdin = reader
		j.input = writer
		j.AcceptsCode = true
	}
	cmd.Stdout, cmd.Stderr = jobOutput{p, j}, jobOutput{p, j}
	if err := cmd.Start(); err != nil {
		if j.input != nil {
			j.input.Close()
		}
		return nil, err
	}
	return cmd.Wait, nil
}

func (p *Pool) LoginInput(id, data string) error {
	p.jobsMu.Lock()
	j := p.jobs[id]
	if j == nil || j.console == nil || j.Done {
		p.jobsMu.Unlock()
		return ErrJobInputClosed
	}
	console := j.console
	p.jobsMu.Unlock()
	_, err := io.WriteString(console, data)
	return err
}
