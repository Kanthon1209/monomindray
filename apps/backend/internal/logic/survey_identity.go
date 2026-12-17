package logic

import (
	"encoding/json"
	"errors"
	"regexp"
	"strings"

	"mindray/internal/model"

	"github.com/jackc/pgx/v5/pgconn"
)

// Only reject recognizable survey topics. Parentheses can be part of a campus name.
var hospitalTopicSuffix = regexp.MustCompile(`(医院|卫生院|卫生服务中心|诊所|检验所|院区)\s*([（(]\s*(血球|血常规|生化|免疫|凝血|血凝|尿液|化学发光|微生物|血细胞)\s*[）)])$`)

func validateNewSurveyHospitalName(name string) error {
	if match := hospitalTopicSuffix.FindStringSubmatch(strings.TrimSpace(name)); match != nil {
		return NewCodeError(400, "请填写医院全称，去掉采集项目「"+match[3]+"」")
	}
	return nil
}

func isHospitalNameSchemaField(f schemaFieldMeta) bool {
	t := strings.TrimSpace(f.Target)
	if t == "hospital.name" || t == "hospital.archive.customerName" {
		return true
	}
	if strings.EqualFold(strings.TrimSpace(f.OptionsSource), "hospitals") {
		return true
	}
	k := strings.ToLower(strings.TrimSpace(f.Key))
	if k == "name" || k == "hospitalname" || k == "customername" || k == "hospital_name" || k == "customer_name" {
		return true
	}
	label := f.Label
	return strings.Contains(label, "客户名称") || strings.Contains(label, "医院名称")
}

func hospitalNameFieldKeys(schemaJSON json.RawMessage) []string {
	out := make([]string, 0)
	for _, f := range parseSchemaFields(schemaJSON) {
		if strings.TrimSpace(f.Key) == "" || strings.EqualFold(strings.TrimSpace(f.Type), "repeat") {
			continue
		}
		if isHospitalNameSchemaField(f) {
			out = append(out, f.Key)
		}
	}
	return uniqueStrings(out)
}

func assignmentEffectiveLockedKeys(a *model.SurveyAssignment) []string {
	locked := effectiveLockedKeys(a.Schema, a.LockedKeys)
	if a != nil && a.HospitalId != nil && *a.HospitalId > 0 {
		locked = uniqueStrings(append(locked, hospitalNameFieldKeys(a.Schema)...))
	}
	return locked
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func hospitalNamesEqual(a, b string) bool {
	return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
}

func hospitalNameConflictError(name, province, city string) error {
	loc := strings.TrimSpace(strings.Join([]string{strings.TrimSpace(province), strings.TrimSpace(city)}, " "))
	if loc != "" {
		return NewCodeError(409, "已存在同名客户「"+name+"」（"+loc+"），无法创建或更新为此名称")
	}
	return NewCodeError(409, "已存在同名客户「"+name+"」，无法创建或更新为此名称")
}

// rejectHospitalNameConflict reports a unique (name, province, city) clash with
// another hospital. hospitalID 0 means a create (any match is a conflict).
func (l *SurveyLogic) rejectHospitalNameConflict(hospitalID int64, name, province, city string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	other, err := l.svcCtx.HospitalModel.FindByNameProvinceCity(l.ctx, name, province, city)
	if err != nil {
		l.Errorf("check hospital name conflict: %v", err)
		return ErrInternal
	}
	if other != nil && other.Id != hospitalID {
		return hospitalNameConflictError(name, province, city)
	}
	return nil
}

func forceAssignedHospitalAnswers(a *model.SurveyAssignment, answers map[string]any) map[string]any {
	if a == nil || a.HospitalId == nil || *a.HospitalId <= 0 {
		return answers
	}
	name := strings.TrimSpace(a.HospitalName)
	if name == "" {
		return answers
	}
	out := map[string]any{}
	for k, v := range answers {
		out[k] = v
	}
	for _, k := range hospitalNameFieldKeys(a.Schema) {
		out[k] = name
	}
	return out
}

func (l *SurveyLogic) resolveSubmissionHospitalID(a *model.SurveyAssignment, reqHospitalID *int64, answers map[string]any) (*int64, error) {
	if a != nil && a.HospitalId != nil && *a.HospitalId > 0 {
		return a.HospitalId, nil
	}
	ansName := extractHospitalNameFromAnswers(a.Schema, answers)
	if reqHospitalID != nil && *reqHospitalID > 0 {
		h, err := l.svcCtx.HospitalModel.FindById(l.ctx, *reqHospitalID)
		if err != nil {
			return nil, ErrInternal
		}
		if h != nil && (ansName == "" || strings.EqualFold(strings.TrimSpace(h.Name), ansName)) {
			id := h.Id
			return &id, nil
		}
	}
	if ansName != "" {
		h, err := l.svcCtx.HospitalModel.FindByName(l.ctx, ansName)
		if err != nil {
			return nil, ErrInternal
		}
		if h != nil {
			id := h.Id
			return &id, nil
		}
	}
	return nil, nil
}

func extractHospitalNameFromAnswers(schemaJSON json.RawMessage, answers map[string]any) string {
	if len(answers) == 0 {
		return ""
	}
	for _, k := range hospitalNameFieldKeys(schemaJSON) {
		if s := answerString(answers, k); s != "" {
			return s
		}
	}
	for _, k := range []string{"name", "hospitalName", "hospital_name", "customerName", "customer_name"} {
		if s := answerString(answers, k); s != "" {
			return s
		}
	}
	return ""
}

func cityFromBranchOrDefault(branchOffice, province string) string {
	b := strings.TrimSpace(branchOffice)
	b = strings.TrimSuffix(b, "分公司")
	b = strings.TrimSpace(b)
	if b != "" {
		if strings.HasSuffix(b, "市") || strings.HasSuffix(b, "地区") || strings.HasSuffix(b, "州") || strings.HasSuffix(b, "县") {
			return b
		}
		return b + "市"
	}
	if strings.TrimSpace(province) == "" || strings.TrimSpace(province) == defaultDashboardProvince {
		return "合肥市"
	}
	return strings.TrimSpace(province)
}

func isAllowedHospitalLevel(level string) bool {
	switch strings.TrimSpace(level) {
	case "三级甲等", "三级乙等", "二级甲等", "二级乙等", "一级":
		return true
	default:
		return false
	}
}

func isAllowedHospitalType(typ string) bool {
	switch strings.TrimSpace(typ) {
	case "综合医院", "专科医院", "中医医院", "妇幼保健院":
		return true
	default:
		return false
	}
}
