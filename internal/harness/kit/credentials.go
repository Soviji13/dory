package kit

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	// RenewMargin is how long before its expiry a token counts as expired. The
	// harnesses renew theirs about five minutes early.
	RenewMargin = 5 * time.Minute
	// renewRetry spaces the attempts when a renewal did not work, so an
	// offline node does not hold every turn back.
	renewRetry = time.Minute
)

// renewal is the state of one credentials file. Its one-slot channel is a
// lock that a caller can stop waiting for.
type renewal struct {
	slot   chan struct{}
	failed time.Time // guarded by slot
}

var renewals sync.Map // credentials path → *renewal

// RenewOnce makes sure that only one process renews the credentials in path.
// Harness processes share them and their refresh token works once, so several
// processes starting with an expired token can sign the account out. While
// expired holds, the first caller runs renew and the others wait for it.
func RenewOnce(ctx context.Context, path string, expired func() bool, renew func(context.Context)) {
	if !expired() {
		return
	}
	v, _ := renewals.LoadOrStore(path, &renewal{slot: make(chan struct{}, 1)})
	r := v.(*renewal)
	select {
	case r.slot <- struct{}{}:
	case <-ctx.Done():
		return
	}
	defer func() { <-r.slot }()
	if !expired() || time.Since(r.failed) < renewRetry {
		return
	}
	// A caller that gives up must not kill a renewal others wait for.
	renew(context.WithoutCancel(ctx))
	r.failed = time.Time{}
	if expired() {
		r.failed = time.Now()
	}
}

// CredentialsPath is file in the configuration directory of an account: its
// own home, the one set in the environment or the default one.
func CredentialsPath(home, env, defaultDir, file string) string {
	if home == "" {
		home = os.Getenv(env)
	}
	if home == "" {
		user, _ := os.UserHomeDir()
		home = filepath.Join(user, defaultDir)
	}
	return filepath.Join(home, file)
}

// ReadJSON decodes a JSON file and says whether it could.
func ReadJSON(path string, out any) bool {
	raw, err := os.ReadFile(path)
	return err == nil && json.Unmarshal(raw, out) == nil
}
