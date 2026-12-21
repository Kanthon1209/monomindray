package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mindray/internal/authx"
	"mindray/internal/logic"
	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"

	"golang.org/x/crypto/bcrypt"
)

type previewUsers struct {
	model.UserModel
	users map[int64]*model.User
}

func (m previewUsers) FindById(_ context.Context, id int64) (*model.User, error) {
	return m.users[id], nil
}
func (m previewUsers) List(_ context.Context, f model.UserListFilter) ([]model.User, int64, error) {
	if f.Role != "collector" || f.Status != model.StatusApproved {
		panic("missing collector filter")
	}
	return []model.User{*m.users[2]}, 1, nil
}

type previewSurveys struct{ model.SurveyModel }

func (m previewSurveys) FindAssignmentById(_ context.Context, id int64) (*model.SurveyAssignment, error) {
	return &model.SurveyAssignment{Id: id, AssigneeId: 2, Status: "in_progress", Schema: []byte(`{"fields":[{"key":"note","type":"text","label":"Note"}]}`)}, nil
}
func (m previewSurveys) ListAssignments(ctx context.Context, f model.SurveyAssignmentFilter) ([]model.SurveyAssignment, int64, error) {
	if f.AssigneeId != 2 {
		panic("missing task filter")
	}
	a, _ := m.FindAssignmentById(ctx, 7)
	return []model.SurveyAssignment{*a}, 1, nil
}
func (m previewSurveys) FindSubmissionByAssignment(_ context.Context, id int64) (*model.SurveySubmission, error) {
	return &model.SurveySubmission{AssignmentId: id, Answers: map[string]any{"note": "sample answer"}}, nil
}

func TestPreviewAccess(t *testing.T) {
	path := filepath.Join(t.TempDir(), "preview")
	hash, err := bcrypt.GenerateFromPassword([]byte("sample-password"), bcrypt.MinCost)
	if err != nil || os.WriteFile(path, hash, 0600) != nil {
		t.Fatal("test hash")
	}
	users := previewUsers{users: map[int64]*model.User{
		1: {Id: 1, Role: "admin", Status: model.StatusApproved},
		2: {Id: 2, Role: "collector", Status: model.StatusApproved, Name: "Sample"},
		3: {Id: 3, Role: "collector", Status: model.StatusApproved},
	}}
	sc := &svc.ServiceContext{UserModel: users, SurveyModel: previewSurveys{}, SurveyPreview: authx.LoadSurveyPreview(path)}
	ctx := context.WithValue(context.WithValue(context.Background(), "role", "admin"), "userId", int64(1))
	rt := NewAPIRouter()
	if err := rt.Handle("POST", previewPath, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		dump, err := httputil.DumpRequest(r, true)
		if err != nil || strings.Contains(string(dump), "sample-password") || strings.Contains(string(dump), "sample-token") {
			t.Fatal("request exposed to logging")
		}
		UnlockSurveyPreviewHandler(sc)(w, r)
	})); err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", previewPath, strings.NewReader(`{"password":"sample-password"}`)).WithContext(ctx)
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: previewCookie, Value: "sample-token"})
	rt.ServeHTTP(w, req)
	cookies := w.Result().Cookies()
	if w.Code != 200 || len(cookies) != 1 || !strings.Contains(w.Body.String(), "Sample") || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("unlock failed", w.Code)
	}
	cookie := cookies[0]
	if !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteStrictMode || cookie.Path != previewPath || cookie.MaxAge != 1200 || strings.Contains(w.Body.String(), cookie.Value) {
		t.Fatal("unsafe cookie")
	}
	admin := logic.NewSurveyLogic(ctx, sc)
	tasks := &types.SurveyPreviewTasksRequest{CollectorId: 2}
	if _, err := admin.ListSurveyPreviewTasks("", tasks); logic.HTTPStatus(err) != 403 {
		t.Fatal("missing grant")
	}
	if res, err := admin.ListSurveyPreviewTasks(cookie.Value, tasks); err != nil || res.Total != 1 {
		t.Fatal("list failed")
	}
	form := &types.SurveyPreviewFormRequest{CollectorId: 2, Id: 7}
	if res, err := admin.GetSurveyPreviewForm(cookie.Value, form); err != nil || res.Assignment.Answers["note"] != "sample answer" {
		t.Fatal("saved answer missing")
	}
	form.CollectorId = 3
	if _, err := admin.GetSurveyPreviewForm(cookie.Value, form); logic.HTTPStatus(err) != 404 {
		t.Fatal("assignment mismatch")
	}
	if _, err := admin.GetMyAssignment(7); logic.HTTPStatus(err) != 403 {
		t.Fatal("personal endpoint accepted another user")
	}
	if _, err := admin.SaveDraft(7, &types.SaveSurveyAnswersRequest{}); logic.HTTPStatus(err) != 403 {
		t.Fatal("admin draft")
	}
	if _, err := admin.Submit(7, &types.SaveSurveyAnswersRequest{}); logic.HTTPStatus(err) != 403 {
		t.Fatal("admin submit")
	}
	users.users[2].Status = "pending"
	if _, err := admin.ListSurveyPreviewTasks(cookie.Value, tasks); logic.HTTPStatus(err) != 403 {
		t.Fatal("inactive collector")
	}
	users.users[2].Status = model.StatusApproved
	users.users[1].Status = "rejected"
	if _, err := admin.ListSurveyPreviewTasks(cookie.Value, tasks); logic.HTTPStatus(err) != 403 {
		t.Fatal("inactive admin")
	}
	users.users[1].Status = model.StatusApproved
	ordinary := logic.NewSurveyLogic(context.WithValue(ctx, "role", "collector"), sc)
	if _, _, err := ordinary.UnlockSurveyPreview(&types.UnlockSurveyPreviewRequest{Password: "sample-password"}); logic.HTTPStatus(err) != 403 {
		t.Fatal("collector accepted")
	}
	if err := rt.Handle("DELETE", previewPath, LockSurveyPreviewHandler(sc)); err != nil {
		t.Fatal(err)
	}
	lock := httptest.NewRequest("DELETE", previewPath, nil).WithContext(ctx)
	lock.AddCookie(cookie)
	out := httptest.NewRecorder()
	rt.ServeHTTP(out, lock)
	if out.Code != 204 || out.Result().Cookies()[0].MaxAge >= 0 || sc.SurveyPreview.Allowed(1, cookie.Value) {
		t.Fatal("logout failed")
	}
}
