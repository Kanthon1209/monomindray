package main

import (
	"flag"
	"fmt"
	"path/filepath"

	"mindray/internal/authx"
	"mindray/internal/config"
	"mindray/internal/handler"
	"mindray/internal/logic"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/zeromicro/go-zero/core/conf"
	"github.com/zeromicro/go-zero/rest"
	"github.com/zeromicro/go-zero/rest/httpx"
)

var configFile = flag.String("f", "etc/mindray-api.yaml", "the config file")

func main() {
	flag.Parse()

	var c config.Config
	conf.MustLoad(*configFile, &c)

	httpx.SetErrorHandler(func(err error) (int, any) {
		code := logic.HTTPStatus(err)
		return code, types.ErrorResponse{Code: code, Msg: err.Error()}
	})

	server := rest.MustNewServer(c.RestConf, rest.WithRouter(handler.NewAPIRouter()), rest.WithCors("*"))
	defer server.Stop()

	ctx := svc.NewServiceContext(c)
	ctx.SurveyPreview = authx.LoadSurveyPreview(filepath.Join(filepath.Dir(*configFile), "survey-preview.bcrypt"))
	handler.RegisterHandlers(server, ctx)

	fmt.Printf("Starting server at %s:%d...\n", c.Host, c.Port)
	server.Start()
}
