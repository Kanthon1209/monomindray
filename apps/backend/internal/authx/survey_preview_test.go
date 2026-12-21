package authx

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"
)

func TestPreviewGrant(t *testing.T) {
	path := filepath.Join(t.TempDir(), "preview")
	if token, err := LoadSurveyPreview(path).Unlock(1, "example"); err != ErrPreviewDenied || token != "" {
		t.Fatal("missing config must deny access")
	}
	if err := os.WriteFile(path, []byte("invalid"), 0600); err != nil || LoadSurveyPreview(path) != nil {
		t.Fatal("invalid config")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte("example"), bcrypt.MinCost)
	if err != nil || os.WriteFile(path, hash, 0600) != nil {
		t.Fatal("test hash")
	}
	p := LoadSurveyPreview(path)
	for i := 0; i < 5; i++ {
		if _, err := p.Unlock(1, "wrong"); err != ErrPreviewDenied {
			t.Fatal(err)
		}
	}
	if _, err := p.Unlock(1, "example"); err != ErrPreviewLimited {
		t.Fatal("rate limit")
	}
	token, err := p.Unlock(2, "example")
	if err != nil || !p.Allowed(2, token) || p.Allowed(1, token) || p.Allowed(2, "") {
		t.Fatal("identity binding")
	}
	next, err := p.Unlock(2, "example")
	if err != nil || p.Allowed(2, token) || next == token {
		t.Fatal("rotation")
	}
	p.Lock(2, token)
	if !p.Allowed(2, next) {
		t.Fatal("stale logout")
	}
	p.Lock(2, next)
	if p.Allowed(2, next) {
		t.Fatal("logout")
	}
	p.grants[2] = previewGrant{token: next, expires: time.Now().Add(-time.Second)}
	if p.Allowed(2, next) {
		t.Fatal("expired")
	}
}
