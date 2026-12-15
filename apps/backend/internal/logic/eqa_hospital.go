package logic

import (
	"strings"
	"time"

	"mindray/internal/model"
)

// EqaScopeUpsert is one exam scope (national / provincial) for dual-scope writeback.
type EqaScopeUpsert struct {
	Participating bool
	Codes         []string
}

// EqaHospitalUpsert is the domain payload for a hospital × year EQA snapshot.
type EqaHospitalUpsert struct {
	Year       int
	National   *EqaScopeUpsert
	Provincial *EqaScopeUpsert
}

// deriveEqaParticipationTag builds the year-level EQA label from scope presence.
// Matches common xlsx values such as EQA（国）+EQA（省、市）.
func deriveEqaParticipationTag(hasNational, hasProvincial bool) string {
	if hasNational && hasProvincial {
		return "EQA（国）+EQA（省、市）"
	}
	if hasNational {
		return "EQA（国）"
	}
	if hasProvincial {
		return "EQA（省、市）"
	}
	return ""
}

// UpsertHospitalEQA writes national and/or provincial participation for one hospital×year.
// participating=false deletes that scope's participation row (if any).
// Codes must belong to the matching field_registry parent (scope.national / scope.provincial).
func (l *EqaLogic) UpsertHospitalEQA(actorID, hospitalID int64, payload EqaHospitalUpsert) error {
	if hospitalID <= 0 {
		return nil
	}
	year := payload.Year
	if year <= 0 {
		year = time.Now().Year()
	}
	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		return err
	}
	allowed := map[string]map[string]struct{}{
		"national":   {},
		"provincial": {},
	}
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

	applyScope := func(scope string, part *EqaScopeUpsert) error {
		if part == nil {
			return nil
		}
		existing, err := l.svcCtx.EqaModel.FindParticipationByKey(l.ctx, hospitalID, year, scope)
		if err != nil {
			return err
		}
		clear := func() error {
			if existing == nil {
				return nil
			}
			hid, pid := hospitalID, existing.Id
			if err := l.svcCtx.EqaModel.DeleteParticipation(l.ctx, existing.Id); err != nil {
				return err
			}
			_ = l.svcCtx.EqaModel.AddChangeLog(l.ctx, &pid, &hid, actorID, "survey_approve_clear", map[string]any{
				"year": year, "scope": scope,
			})
			return nil
		}
		if !part.Participating {
			return clear()
		}
		// validate codes; empty after filter ⇒ not participating
		codes := make([]string, 0, len(part.Codes))
		seen := map[string]struct{}{}
		allow := allowed[scope]
		for _, c := range part.Codes {
			c = strings.TrimSpace(c)
			if c == "" {
				continue
			}
			if _, ok := allow[c]; !ok {
				return NewCodeError(400, "无效 EQA 科目："+c)
			}
			if _, ok := seen[c]; ok {
				continue
			}
			seen[c] = struct{}{}
			codes = append(codes, c)
		}
		if len(codes) == 0 {
			return clear()
		}
		p := existing
		if p == nil {
			owner := actorID
			p, err = l.svcCtx.EqaModel.CreateParticipation(l.ctx, &model.EqaParticipation{
				HospitalId: hospitalID, Year: year, Scope: scope, OwnerUserId: &owner,
			})
			if err != nil {
				return err
			}
		}
		items := make([]model.EqaParticipationItem, 0, len(codes))
		for _, c := range codes {
			items = append(items, model.EqaParticipationItem{FieldCode: c, Value: true})
		}
		if err := l.svcCtx.EqaModel.ReplaceItems(l.ctx, p.Id, items); err != nil {
			return err
		}
		pid, hid := p.Id, hospitalID
		return l.svcCtx.EqaModel.AddChangeLog(l.ctx, &pid, &hid, actorID, "survey_approve_writeback", map[string]any{
			"year": year, "scope": scope, "itemCount": len(items),
		})
	}

	if err := applyScope("national", payload.National); err != nil {
		return err
	}
	if err := applyScope("provincial", payload.Provincial); err != nil {
		return err
	}

	// Sync year-level tags from remaining scopes so list/API match derived display.
	nat, err := l.svcCtx.EqaModel.FindParticipationByKey(l.ctx, hospitalID, year, "national")
	if err != nil {
		return err
	}
	prov, err := l.svcCtx.EqaModel.FindParticipationByKey(l.ctx, hospitalID, year, "provincial")
	if err != nil {
		return err
	}
	derived := deriveEqaParticipationTag(nat != nil, prov != nil)
	tags := []string{}
	if derived != "" {
		tags = []string{derived}
	}
	for _, row := range []*model.EqaParticipation{nat, prov} {
		if row == nil {
			continue
		}
		same := len(row.Tags) == len(tags)
		if same {
			for i := range tags {
				if row.Tags[i] != tags[i] {
					same = false
					break
				}
			}
		}
		if same {
			continue
		}
		row.Tags = tags
		if _, err := l.svcCtx.EqaModel.UpdateParticipation(l.ctx, row); err != nil {
			return err
		}
	}
	return nil
}
