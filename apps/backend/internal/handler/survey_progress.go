package handler

import (
	"net/http"

	"mindray/internal/logic"
	"mindray/internal/svc"

	"github.com/zeromicro/go-zero/rest/httpx"
)

func ListCollectorProgressHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		resp, err := logic.NewSurveyLogic(r.Context(), svcCtx).ListCollectorProgress()
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}
	}
}

func ListCollectorProgressExportHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		resp, err := logic.NewSurveyLogic(r.Context(), svcCtx).ListCollectorProgressExport()
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}
	}
}
