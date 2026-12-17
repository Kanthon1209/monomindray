package logic

import (
	"encoding/json"
	"testing"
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

func TestCityFromBranchOrDefault(t *testing.T) {
	if got := cityFromBranchOrDefault("芜湖分公司", "安徽省"); got != "芜湖市" {
		t.Fatalf("expected 芜湖市, got %q", got)
	}
	if got := cityFromBranchOrDefault("", "安徽省"); got != "合肥市" {
		t.Fatalf("expected 合肥市, got %q", got)
	}
	if got := cityFromBranchOrDefault("", "江苏省"); got != "江苏省" {
		t.Fatalf("expected 江苏省, got %q", got)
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
