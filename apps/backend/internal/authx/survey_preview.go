package authx

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"os"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const PreviewDuration = 20 * time.Minute

var ErrPreviewLimited = errors.New("preview attempts exhausted")
var ErrPreviewDenied = errors.New("preview denied")

type previewGrant struct {
	token    string
	expires  time.Time
	window   time.Time
	attempts int
}

// Preview grants supplement an authenticated administrator session. They are
// deliberately short-lived, process-local and never accepted as a user JWT.
type SurveyPreview struct {
	hash   []byte
	mu     sync.Mutex
	grants map[int64]previewGrant
}

func LoadSurveyPreview(path string) *SurveyPreview {
	hash, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	hash = bytes.TrimSpace(hash)
	if _, err := bcrypt.Cost(hash); err != nil {
		return nil
	}
	return &SurveyPreview{hash: hash, grants: make(map[int64]previewGrant)}
}

func (p *SurveyPreview) Unlock(uid int64, password string) (string, error) {
	if p == nil || uid <= 0 || len(password) == 0 || len(password) > 72 {
		return "", ErrPreviewDenied
	}
	p.mu.Lock()
	g := p.grants[uid]
	now := time.Now()
	if !now.Before(g.window) {
		g.window = now.Add(5 * time.Minute)
		g.attempts = 0
	}
	if g.attempts >= 5 {
		p.mu.Unlock()
		return "", ErrPreviewLimited
	}
	g.attempts++
	p.grants[uid] = g
	p.mu.Unlock()
	if bcrypt.CompareHashAndPassword(p.hash, []byte(password)) != nil {
		return "", ErrPreviewDenied
	}
	var buf [32]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", err
	}
	token := base64.RawURLEncoding.EncodeToString(buf[:])
	p.mu.Lock()
	p.grants[uid] = previewGrant{token: token, expires: time.Now().Add(PreviewDuration)}
	p.mu.Unlock()
	return token, nil
}

func (p *SurveyPreview) Allowed(uid int64, token string) bool {
	if p == nil || token == "" {
		return false
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	g := p.grants[uid]
	return time.Now().Before(g.expires) && g.token == token
}

func (p *SurveyPreview) Lock(uid int64, token string) {
	if p == nil || token == "" {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if g := p.grants[uid]; g.token == token {
		g.token = ""
		p.grants[uid] = g
	}
}
