package logic

import (
	"strings"
	"time"
)

// WritebackFromSurveyAnswers upserts EQA participation from approved survey answers.
// Prefers structured eqa_block answer; falls back to legacy flat eqa_scope + boolean fields.
func (l *EqaLogic) WritebackFromSurveyAnswers(actorID, hospitalID int64, answers map[string]any) error {
	if hospitalID <= 0 || answers == nil {
		return nil
	}
	if payload, ok := extractEqaBlockUpsert(answers); ok {
		return l.UpsertHospitalEQA(actorID, hospitalID, payload)
	}
	return l.writebackLegacyFlat(actorID, hospitalID, answers)
}

func extractEqaBlockUpsert(answers map[string]any) (EqaHospitalUpsert, bool) {
	var raw any
	if v, ok := answers["eqa"]; ok && v != nil {
		raw = v
	} else {
		for _, v := range answers {
			m, ok := v.(map[string]any)
			if !ok {
				continue
			}
			// Heuristic: object with national/provincial keys
			_, hasN := m["national"]
			_, hasP := m["provincial"]
			if hasN || hasP {
				raw = v
				break
			}
		}
	}
	if raw == nil {
		return EqaHospitalUpsert{}, false
	}
	m, ok := raw.(map[string]any)
	if !ok {
		return EqaHospitalUpsert{}, false
	}
	_, hasN := m["national"]
	_, hasP := m["provincial"]
	if !hasN && !hasP && m["year"] == nil {
		return EqaHospitalUpsert{}, false
	}
	out := EqaHospitalUpsert{Year: int(anyToInt64(m["year"]))}
	if hasN {
		out.National = parseScopeUpsert(m["national"])
	}
	if hasP {
		out.Provincial = parseScopeUpsert(m["provincial"])
	}
	// If both nil pointers somehow, still treat as block present with neither participating
	if out.National == nil && out.Provincial == nil {
		out.National = &EqaScopeUpsert{Participating: false}
		out.Provincial = &EqaScopeUpsert{Participating: false}
	}
	return out, true
}

func parseScopeUpsert(v any) *EqaScopeUpsert {
	if v == nil {
		return &EqaScopeUpsert{Participating: false}
	}
	switch t := v.(type) {
	case bool:
		// Legacy bool-only scope: no subjects → treat as not participating when false;
		// true without codes is invalid under subject-derived rules → not participating.
		return &EqaScopeUpsert{Participating: false}
	case map[string]any:
		codes := make([]string, 0)
		switch c := t["codes"].(type) {
		case []any:
			for _, x := range c {
				s := strings.TrimSpace(anyToString(x))
				if s != "" {
					codes = append(codes, s)
				}
			}
		case []string:
			for _, x := range c {
				s := strings.TrimSpace(x)
				if s != "" {
					codes = append(codes, s)
				}
			}
		}
		// Participation is implied solely by selected subjects (no empty parent checkbox).
		if len(codes) == 0 {
			return &EqaScopeUpsert{Participating: false}
		}
		return &EqaScopeUpsert{Participating: true, Codes: codes}
	default:
		return &EqaScopeUpsert{Participating: false}
	}
}

func (l *EqaLogic) writebackLegacyFlat(actorID, hospitalID int64, answers map[string]any) error {
	year := int(anyToInt64(answers["eqa_year"]))
	if year <= 0 {
		year = time.Now().Year()
	}

	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		return err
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
		// No EQA signal at all
		return nil
	}

	payload := EqaHospitalUpsert{Year: year}
	if hasNat || scopeHint == "national" || scopeHint == "" {
		// If only provincial hint, skip national unless codes present
		if len(natCodes) > 0 || scopeHint == "national" {
			payload.National = &EqaScopeUpsert{Participating: true, Codes: natCodes}
		}
	}
	if hasProv || scopeHint == "provincial" {
		if len(provCodes) > 0 || scopeHint == "provincial" {
			payload.Provincial = &EqaScopeUpsert{Participating: true, Codes: provCodes}
		}
	}
	// Dual: if both code sets present, write both regardless of single scope hint
	if len(natCodes) > 0 {
		payload.National = &EqaScopeUpsert{Participating: true, Codes: natCodes}
	}
	if len(provCodes) > 0 {
		payload.Provincial = &EqaScopeUpsert{Participating: true, Codes: provCodes}
	}
	if payload.National == nil && payload.Provincial == nil {
		return nil
	}
	return l.UpsertHospitalEQA(actorID, hospitalID, payload)
}

func truthy(v any) bool {
	switch t := v.(type) {
	case bool:
		return t
	case string:
		s := strings.TrimSpace(strings.ToLower(t))
		return s == "1" || s == "true" || s == "yes" || s == "是" || s == "on"
	case float64:
		return t != 0
	case int:
		return t != 0
	case int64:
		return t != 0
	default:
		return false
	}
}

func anyToInt64(v any) int64 {
	switch t := v.(type) {
	case float64:
		return int64(t)
	case int64:
		return t
	case int:
		return int64(t)
	case string:
		var n int64
		_, _ = fmtSscanf(t, &n)
		return n
	default:
		return 0
	}
}

func fmtSscanf(s string, n *int64) (int, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, nil
	}
	var x int64
	for _, c := range s {
		if c < '0' || c > '9' {
			break
		}
		x = x*10 + int64(c-'0')
	}
	*n = x
	return 1, nil
}
