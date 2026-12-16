package claude

import (
	"context"
	"time"

	"github.com/migueel15/dory/internal/harness/kit"
)

// renew renews an expired token before other processes of the account start.
// Where Claude Code keeps it outside this file, as in the macOS keychain, its
// expiry is unknown and nothing is done.
func (c Claude) renew(ctx context.Context) {
	path := kit.CredentialsPath(c.Home, c.ConfigEnv(), ".claude", ".credentials.json")
	kit.RenewOnce(ctx, path, func() bool { return tokenExpired(path, time.Now()) }, func(ctx context.Context) {
		// Claude Code renews the token while it starts.
		claudeModels(ctx, c.bin(), c.Environ())
	})
}

func tokenExpired(path string, now time.Time) bool {
	var file struct {
		OAuth struct {
			RefreshToken string `json:"refreshToken"`
			ExpiresAt    int64  `json:"expiresAt"`
		} `json:"claudeAiOauth"`
	}
	if !kit.ReadJSON(path, &file) || file.OAuth.RefreshToken == "" {
		return false
	}
	return !now.Add(kit.RenewMargin).Before(time.UnixMilli(file.OAuth.ExpiresAt))
}
