package codex

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCredentials(t *testing.T) {
	home, now := t.TempDir(), time.Now()
	c := Codex{Home: home}
	path := filepath.Join(home, "auth.json")
	if tokenExpired(path, now) || c.signedAccount() != "" {
		t.Fatal("a missing file has no expiry or account")
	}
	for account, left := range map[string]time.Duration{"a": time.Hour, "b": -time.Hour} {
		claims := base64.RawURLEncoding.EncodeToString(fmt.Appendf(nil, `{"exp":%d}`, now.Add(left).Unix()))
		body := fmt.Sprintf(`{"tokens":{"access_token":"h.%s.s","refresh_token":"r","account_id":%q}}`, claims, account)
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		if got := tokenExpired(path, now); got != (left < 0) {
			t.Errorf("left %v: expired = %v", left, got)
		}
		if got := c.signedAccount(); got != account {
			t.Errorf("account = %q, want %q", got, account)
		}
	}
}
