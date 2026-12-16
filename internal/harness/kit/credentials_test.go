package kit

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/migueel15/dory/internal/cmdexec"
)

func TestRenewOnceSharesOneRenewal(t *testing.T) {
	var expired atomic.Bool
	var runs atomic.Int32
	expired.Store(true)
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			RenewOnce(t.Context(), t.Name(), expired.Load, func(context.Context) {
				runs.Add(1)
				time.Sleep(30 * time.Millisecond)
				expired.Store(false)
			})
			if expired.Load() {
				t.Error("a caller went on before the renewal ended")
			}
		})
	}
	wg.Wait()
	if runs.Load() != 1 {
		t.Fatalf("renewals = %d, want 1", runs.Load())
	}
}

func TestRenewOnceDoesNotRepeatAFailure(t *testing.T) {
	runs := 0
	for range 3 {
		RenewOnce(t.Context(), t.Name(), func() bool { return true }, func(context.Context) { runs++ })
	}
	if runs != 1 {
		t.Fatalf("renewals = %d, want 1", runs)
	}
}

func TestRenewOnceWaiterCanGiveUp(t *testing.T) {
	started, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	always := func() bool { return true }
	go func() {
		defer close(done)
		RenewOnce(context.Background(), t.Name(), always, func(context.Context) { close(started); <-release })
	}()
	<-started
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	RenewOnce(ctx, t.Name(), always, func(context.Context) { t.Error("second renewal") })
	close(release)
	<-done
}

func TestAskLetsTheProcessSaveBeforeItEnds(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("needs sh")
	}
	saved := filepath.Join(t.TempDir(), "saved")
	cmd := cmdexec.Command("sh", "-c", `read x; echo answer; cat >/dev/null; sleep 0.1; echo ok > "$0"`, saved)
	if err := Ask(t.Context(), cmd, []string{"ask"}, func([]byte) (bool, error) { return true, nil }); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(saved); err != nil {
		t.Fatal("the process was killed before it saved")
	}
}

func TestAskStopsAProcessThatDoesNotEnd(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("needs sh")
	}
	old := exitGrace
	exitGrace = 50 * time.Millisecond
	defer func() { exitGrace = old }()
	start := time.Now()
	cmd := cmdexec.Command("sh", "-c", `echo answer; exec sleep 20`)
	if err := Ask(t.Context(), cmd, nil, func([]byte) (bool, error) { return true, nil }); err != nil {
		t.Fatal(err)
	}
	if time.Since(start) > 5*time.Second {
		t.Fatal("the process was not stopped")
	}
}
