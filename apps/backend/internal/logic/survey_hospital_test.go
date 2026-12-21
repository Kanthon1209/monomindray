package logic

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"

	"github.com/zeromicro/go-zero/rest/httpx"
)

func TestExtractHospitalNameFromAnswers(t *testing.T) {
	schema := json.RawMessage(`{"fields":[{"key":"custom_hosp","label":"客户名称","type":"text","target":"hospital.name"}]}`)
	got := extractHospitalNameFromAnswers(schema, map[string]any{"custom_hosp": " 合肥新测试医院 "})
	if got != "合肥新测试医院" {
		t.Fatalf("expected 合肥新测试医院, got %q", got)
	}

	gotFallback := extractHospitalNameFromAnswers(nil, map[string]any{"hospital_name": "蚌埠某医院"})
	if gotFallback != "蚌埠某医院" {
		t.Fatalf("expected 蚌埠某医院, got %q", gotFallback)
	}
}

func TestNewHospitalLocation(t *testing.T) {
	known := []model.Hospital{{Province: "安徽省", City: "合肥市"}}
	if checkNewHospitalLocation(known, "", "") == nil ||
		checkNewHospitalLocation(known, "安徽省", "合肥市") == nil ||
		checkNewHospitalLocation([]model.Hospital{{}}, "安徽省", "合肥市") == nil {
		t.Fatal("same name with identical or unknown location needs confirmation")
	}
	if err := checkNewHospitalLocation(known, "安徽省", "芜湖市"); err != nil {
		t.Fatal(err)
	}
}

func TestHospitalNamesEqual(t *testing.T) {
	if !hospitalNamesEqual(" 合肥市第一人民医院 ", "合肥市第一人民医院") {
		t.Fatal("trim should be ignored")
	}
	if !hospitalNamesEqual("Test Hospital", "test hospital") {
		t.Fatal("case should be ignored")
	}
	if hospitalNamesEqual("合肥市第一人民医院", "合肥市第二人民医院") {
		t.Fatal("different names must not be equal")
	}
}

func TestNewSurveyHospitalName(t *testing.T) {
	for _, name := range []string{"第一人民医院（血球）", "第一人民医院 ( 生化 )", "市医院东院区（免疫）"} {
		if validateNewSurveyHospitalName(name) == nil {
			t.Errorf("accepted task name %q", name)
		}
	}
	for _, name := range []string{"第一人民医院", "第一人民医院（东院区）", "市医院(市妇幼保健院)", "血球研究中心"} {
		if err := validateNewSurveyHospitalName(name); err != nil {
			t.Errorf("rejected hospital name %q: %v", name, err)
		}
	}
}

func TestNameOnlyHospitalRequest(t *testing.T) {
	r := httptest.NewRequest("POST", "/api/v1/hospitals", strings.NewReader(`{"name":" 测试卫生院 "}`))
	r.Header.Set("Content-Type", "application/json")
	var req types.HospitalUpsertRequest
	if err := httpx.Parse(r, &req); err != nil {
		t.Fatal(err)
	}
	l := &HospitalLogic{}
	if err := l.validateUpsert(&req); err != nil || req.Name != "测试卫生院" {
		t.Fatalf("name-only request: %v", err)
	}
	for _, invalid := range []types.HospitalUpsertRequest{
		{Name: "  "}, {Name: "测试医院", Level: "未知"}, {Name: "测试医院", Type: "其他"},
	} {
		if l.validateUpsert(&invalid) == nil {
			t.Fatal("invalid profile accepted")
		}
	}
}

type profileHospitals struct {
	model.HospitalModel
	current *model.Hospital
}

func (m profileHospitals) FindById(context.Context, int64) (*model.Hospital, error) {
	return m.current, nil
}

func (m profileHospitals) FindByName(context.Context, string) (*model.Hospital, error) {
	return m.current, nil
}

func TestPublishIncompleteHospital(t *testing.T) {
	ctx := context.Background()
	l := NewSurveyLogic(ctx, &svc.ServiceContext{HospitalModel: profileHospitals{}})
	a := &model.SurveyAssignment{}
	sub := &model.SurveySubmission{Answers: map[string]any{"name": "测试卫生院", "branchOffice": "业务部"}}
	plan, err := l.buildHospitalPublishPlan(a, sub)
	if err != nil {
		t.Fatal(err)
	}
	h := plan.After
	if h.Province != "" || h.City != "" || h.Level != "" || h.Type != "" || h.Status != "pending" {
		t.Fatalf("invented profile details: %+v", h)
	}
	h.Id = 42
	a.HospitalId = &h.Id
	l.svcCtx.HospitalModel = profileHospitals{current: &h}
	sub.Answers["province"] = "安徽省"
	sub.Answers["city"] = "安庆市"
	plan, err = l.buildHospitalPublishPlan(a, sub)
	if err != nil || plan.After.Id != 42 || plan.After.City != "安庆市" || plan.After.Level != "" || plan.After.Status != "pending" {
		t.Fatalf("partial update: %+v, %v", plan, err)
	}
	h = plan.After
	sub.Answers = map[string]any{"level": "一级", "type": "综合医院"}
	plan, err = l.buildHospitalPublishPlan(a, sub)
	if err != nil || plan.After.City != "安庆市" || plan.After.Status != "active" {
		t.Fatalf("complete profile: %+v, %v", plan, err)
	}
	h = plan.After
	sub.Answers = map[string]any{"city": "六安市"}
	plan, err = l.buildHospitalPublishPlan(a, sub)
	if err != nil || plan.After.City != "六安市" || plan.After.Level != "一级" || plan.After.Type != "综合医院" {
		t.Fatalf("preserve known details: %+v, %v", plan, err)
	}
}
