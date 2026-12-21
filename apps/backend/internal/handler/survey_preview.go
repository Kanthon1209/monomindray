package handler

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"path"
	"strings"
	"time"

	"mindray/internal/authx"
	"mindray/internal/logic"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/zeromicro/go-zero/rest/httpx"
	"github.com/zeromicro/go-zero/rest/router"
)

const previewCookie = "__Secure-survey-preview"

const previewPath = "/api/v1/surveys/preview"

type apiRouter struct{ httpx.Router }
type previewKey struct{}
type previewCredentials struct {
	token string
	body  io.ReadCloser
}

func NewAPIRouter() httpx.Router {
	return apiRouter{router.NewRouter()}
}

// go-zero dumps requests on authentication and server errors. Keep the
// password and short-lived cookie outside those dumps, including expired JWTs.
func (rt apiRouter) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	urlPath := path.Clean(r.URL.Path)
	if urlPath == previewPath || strings.HasPrefix(urlPath, previewPath+"/") {
		w.Header().Set("Cache-Control", "private, no-store")
		credentials := previewCredentials{}
		if cookie, err := r.Cookie(previewCookie); err == nil {
			credentials.token = cookie.Value
		}
		r.Header.Del("Cookie")
		if r.Method == http.MethodPost && urlPath == previewPath {
			credentials.body = http.MaxBytesReader(w, r.Body, 1024)
			r.Body, r.ContentLength = http.NoBody, 0
		}
		r = r.WithContext(context.WithValue(r.Context(), previewKey{}, credentials))
	}
	rt.Router.ServeHTTP(w, r)
}

func previewToken(r *http.Request) string {
	credentials, _ := r.Context().Value(previewKey{}).(previewCredentials)
	return credentials.token
}

func setPreviewCookie(w http.ResponseWriter, token string) {
	maxAge := int(authx.PreviewDuration / time.Second)
	if token == "" {
		maxAge = -1
	}
	http.SetCookie(w, &http.Cookie{Name: previewCookie, Value: token, Path: previewPath, MaxAge: maxAge,
		HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode})
}

func UnlockSurveyPreviewHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.UnlockSurveyPreviewRequest
		credentials, _ := r.Context().Value(previewKey{}).(previewCredentials)
		if credentials.body == nil {
			httpx.ErrorCtx(r.Context(), w, logic.ErrForbidden)
			return
		}
		body, err := io.ReadAll(credentials.body)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, logic.ErrForbidden)
			return
		}
		input := r.WithContext(r.Context())
		input.Body, input.ContentLength = io.NopCloser(bytes.NewReader(body)), int64(len(body))
		if err := httpx.Parse(input, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, logic.ErrForbidden)
			return
		}
		resp, token, err := logic.NewSurveyLogic(r.Context(), svcCtx).UnlockSurveyPreview(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
			return
		}
		setPreviewCookie(w, token)
		httpx.OkJsonCtx(r.Context(), w, resp)
	}
}

func LockSurveyPreviewHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if uid, err := authx.UserIDFromCtx(r.Context()); err == nil {
			svcCtx.SurveyPreview.Lock(uid, previewToken(r))
		}
		setPreviewCookie(w, "")
		w.WriteHeader(http.StatusNoContent)
	}
}

func ListSurveyPreviewTasksHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SurveyPreviewTasksRequest
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
			return
		}
		resp, err := logic.NewSurveyLogic(r.Context(), svcCtx).ListSurveyPreviewTasks(previewToken(r), &req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}
	}
}

func GetSurveyPreviewFormHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SurveyPreviewFormRequest
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
			return
		}
		resp, err := logic.NewSurveyLogic(r.Context(), svcCtx).GetSurveyPreviewForm(previewToken(r), &req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}
	}
}
