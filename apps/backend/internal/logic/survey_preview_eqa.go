package logic

import (
	"fmt"
	"strings"
	"time"

	"mindray/internal/types"
)

func (l *SurveyLogic) planEqaWriteback(answers map[string]any) (EqaHospitalUpsert, bool, error) {
	if answers == nil {
		return EqaHospitalUpsert{}, false, nil
	}
	if payload, ok := extractEqaBlockUpsert(answers); ok {
		if payload.Year <= 0 {
			payload.Year = time.Now().Year()
		}
		if err := l.validateEqaUpsertCodes(payload); err != nil {
			return EqaHospitalUpsert{}, false, err
		}
		return payload, true, nil
	}
	payload, ok, err := l.planLegacyEqaWriteback(answers)
	if err != nil || !ok {
		return payload, ok, err
	}
	if err := l.validateEqaUpsertCodes(payload); err != nil {
		return EqaHospitalUpsert{}, false, err
	}
	return payload, true, nil
}

func (l *SurveyLogic) planLegacyEqaWriteback(answers map[string]any) (EqaHospitalUpsert, bool, error) {
	year := int(anyToInt64(answers["eqa_year"]))
	if year <= 0 {
		year = time.Now().Year()
	}
	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		l.Errorf("preview list eqa fields: %v", err)
		return EqaHospitalUpsert{}, false, ErrInternal
	}
	natCodes := make([]string, 0)
	provCodes := make([]string, 0)
	for _, f := range fields {
		if f.ValueType != "boolean" {
			continue
		}
		v, ok := answers[f.Code]
		if !ok || !truthy(v) {
			continue
		}
		if f.ParentCode != nil {
			switch *f.ParentCode {
			case "scope.national":
				natCodes = append(natCodes, f.Code)
			case "scope.provincial":
				provCodes = append(provCodes, f.Code)
			}
		} else if strings.HasPrefix(f.Code, "national.") {
			natCodes = append(natCodes, f.Code)
		} else if strings.HasPrefix(f.Code, "provincial.") {
			provCodes = append(provCodes, f.Code)
		}
	}
	scopeHint := strings.TrimSpace(anyToString(answers["eqa_scope"]))
	hasNat := len(natCodes) > 0 || scopeHint == "national"
	hasProv := len(provCodes) > 0 || scopeHint == "provincial"
	if !hasNat && !hasProv {
		return EqaHospitalUpsert{}, false, nil
	}
	payload := EqaHospitalUpsert{Year: year}
	if len(natCodes) > 0 || scopeHint == "national" {
		payload.National = &EqaScopeUpsert{Participating: len(natCodes) > 0, Codes: natCodes}
	}
	if len(provCodes) > 0 || scopeHint == "provincial" {
		payload.Provincial = &EqaScopeUpsert{Participating: len(provCodes) > 0, Codes: provCodes}
	}
	if len(natCodes) > 0 {
		payload.National = &EqaScopeUpsert{Participating: true, Codes: natCodes}
	}
	if len(provCodes) > 0 {
		payload.Provincial = &EqaScopeUpsert{Participating: true, Codes: provCodes}
	}
	if payload.National == nil && payload.Provincial == nil {
		return EqaHospitalUpsert{}, false, nil
	}
	return payload, true, nil
}

func (l *SurveyLogic) validateEqaUpsertCodes(payload EqaHospitalUpsert) error {
	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		l.Errorf("preview eqa fields: %v", err)
		return ErrInternal
	}
	allowed := map[string]map[string]struct{}{"national": {}, "provincial": {}}
	for _, f := range fields {
		if f.ValueType != "boolean" || f.ParentCode == nil {
			continue
		}
		switch *f.ParentCode {
		case "scope.national":
			allowed["national"][f.Code] = struct{}{}
		case "scope.provincial":
			allowed["provincial"][f.Code] = struct{}{}
		}
	}
	check := func(scope string, part *EqaScopeUpsert) error {
		if part == nil || !part.Participating {
			return nil
		}
		allow := allowed[scope]
		for _, c := range part.Codes {
			c = strings.TrimSpace(c)
			if c == "" {
				continue
			}
			if _, ok := allow[c]; !ok {
				return NewCodeError(400, "无效 EQA 科目："+c)
			}
		}
		return nil
	}
	if err := check("national", payload.National); err != nil {
		return err
	}
	return check("provincial", payload.Provincial)
}

func (l *SurveyLogic) diffPlannedEqa(hospitalID int64, answers map[string]any) ([]types.ApprovePreviewChange, error) {
	payload, ok, err := l.planEqaWriteback(answers)
	if err != nil || !ok {
		return nil, err
	}
	year := payload.Year
	if year <= 0 {
		year = time.Now().Year()
	}
	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		l.Errorf("preview eqa field names: %v", err)
		return nil, ErrInternal
	}
	nameOf := map[string]string{}
	for _, f := range fields {
		if strings.TrimSpace(f.Name) != "" {
			nameOf[f.Code] = f.Name
		} else {
			nameOf[f.Code] = f.Code
		}
	}
	formatCodes := func(codes []string) string {
		out := make([]string, 0, len(codes))
		seen := map[string]struct{}{}
		for _, c := range codes {
			c = strings.TrimSpace(c)
			if c == "" {
				continue
			}
			if _, ok := seen[c]; ok {
				continue
			}
			seen[c] = struct{}{}
			if n := nameOf[c]; n != "" {
				out = append(out, n)
			} else {
				out = append(out, c)
			}
		}
		return strings.Join(out, "、")
	}
	currentLabel := func(scope string) (string, error) {
		p, err := l.svcCtx.EqaModel.FindParticipationByKey(l.ctx, hospitalID, year, scope)
		if err != nil {
			return "", err
		}
		if p == nil {
			return "（未参加）", nil
		}
		items, err := l.svcCtx.EqaModel.ListItems(l.ctx, p.Id)
		if err != nil {
			return "", err
		}
		codes := []string{}
		for _, it := range items {
			if it.Value {
				codes = append(codes, it.FieldCode)
			}
		}
		if len(codes) == 0 {
			return "（未参加）", nil
		}
		return formatCodes(codes), nil
	}
	plannedLabel := func(part *EqaScopeUpsert) string {
		if part == nil {
			return ""
		}
		if !part.Participating || len(part.Codes) == 0 {
			return "（未参加）"
		}
		return formatCodes(part.Codes)
	}

	changes := []types.ApprovePreviewChange{}
	addScope := func(scope, title string, part *EqaScopeUpsert) error {
		if part == nil {
			return nil
		}
		before, err := currentLabel(scope)
		if err != nil {
			l.Errorf("preview eqa current: %v", err)
			return ErrInternal
		}
		after := plannedLabel(part)
		if previewValuesEqual(before, after) {
			return nil
		}
		changes = append(changes, types.ApprovePreviewChange{
			Group:  "EQA",
			Label:  fmt.Sprintf("%d年 %s", year, title),
			Before: previewDisplay(before),
			After:  previewDisplay(after),
		})
		return nil
	}
	if err := addScope("national", "室间质评（国家）", payload.National); err != nil {
		return nil, err
	}
	if err := addScope("provincial", "室间质评（省）", payload.Provincial); err != nil {
		return nil, err
	}
	return changes, nil
}
