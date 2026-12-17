package claude

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTokenExpired(t *testing.T) {
	now := time.Now()
	path := filepath.Join(t.TempDir(), ".credentials.json")
	if tokenExpired(path, now) {
		t.Fatal("a missing file has no expiry")
	}
	for _, c := range []struct {
		refresh string
		left    time.Duration
		want    bool
	}{{"r", time.Hour, false}, {"r", time.Minute, true}, {"r", -time.Hour, true}, {"", -time.Hour, false}} {
		body := fmt.Sprintf(`{"claudeAiOauth":{"refreshToken":%q,"expiresAt":%d}}`, c.refresh, now.Add(c.left).UnixMilli())
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		if got := tokenExpired(path, now); got != c.want {
			t.Errorf("refresh %q, left %v: expired = %v", c.refresh, c.left, got)
		}
	}
}
