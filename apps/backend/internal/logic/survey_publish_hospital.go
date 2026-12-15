package logic

import (
	"strings"

	"mindray/internal/model"
)

func (l *SurveyLogic) publishSubmissionToHospital(reviewerID int64, a *model.SurveyAssignment, sub *model.SurveySubmission) (hospitalPublishOutcome, error) {
	plan, err := l.buildHospitalPublishPlan(a, sub)
	if err != nil {
		return hospitalPublishOutcome{}, err
	}

	var before *approvalHospitalState
	if plan.Existing != nil {
		before, err = l.captureHospitalPublishState(plan.Existing.Id)
		if err != nil {
			l.Errorf("capture hospital before-image: %v", err)
			return hospitalPublishOutcome{}, ErrInternal
		}
	}

	var hospitalID int64
	created := plan.Existing == nil
	if created {
		if err := l.rejectHospitalNameConflict(0, plan.After.Name, plan.After.Province, plan.After.City); err != nil {
			return hospitalPublishOutcome{}, err
		}
		h := plan.After
		h.CreatedBy = ptrInt64(reviewerID)
		h.UpdatedBy = ptrInt64(reviewerID)
		hospitalID, err = l.svcCtx.HospitalModel.Insert(l.ctx, &h)
		if err != nil {
			l.Errorf("insert hospital from survey: %v", err)
			if isUniqueViolation(err) {
				return hospitalPublishOutcome{}, hospitalNameConflictError(plan.After.Name, plan.After.Province, plan.After.City)
			}
			return hospitalPublishOutcome{}, NewCodeError(400, "写入医院失败，可能已存在同名医院或字段不合法")
		}
	} else {
		h := plan.After
		h.UpdatedBy = ptrInt64(reviewerID)
		if err := l.rejectHospitalNameConflict(h.Id, h.Name, h.Province, h.City); err != nil {
			return hospitalPublishOutcome{}, err
		}
		if err := l.svcCtx.HospitalModel.Update(l.ctx, &h); err != nil {
			l.Errorf("update hospital from survey: %v", err)
			if isUniqueViolation(err) {
				return hospitalPublishOutcome{}, hospitalNameConflictError(h.Name, h.Province, h.City)
			}
			return hospitalPublishOutcome{}, NewCodeError(400, "更新医院失败，请检查字段是否合法")
		}
		hospitalID = h.Id
	}

	if err := l.publishDevices(reviewerID, hospitalID, plan.DeviceRows); err != nil {
		return hospitalPublishOutcome{}, err
	}
	if err := l.dualWriteMasterData(hospitalID, plan.After.Archive, plan.Attributes, plan.Metrics); err != nil {
		l.Errorf("dual-write master data: %v", err)
		// non-fatal for approve: hospital/devices already saved
	}
	return hospitalPublishOutcome{HospitalID: hospitalID, Created: created, Before: before}, nil
}

func (l *SurveyLogic) dualWriteMasterData(hospitalID int64, archive map[string]any, attributes, metrics map[string]string) error {
	md := l.svcCtx.MasterDataModel
	if stage, ok := attributes["customer_stage"]; ok && !model.IsAllowedEnum(stage, model.CustomerStageEnum) {
		return NewCodeError(400, "客户所在阶段不在可选范围内："+stage)
	}
	if err := md.UpsertAttributes(l.ctx, hospitalID, attributes); err != nil {
		return err
	}
	year := model.CurrentMetricYear()
	if err := md.UpsertMetrics(l.ctx, hospitalID, year, metrics); err != nil {
		return err
	}
	// SyncAssaysFromArchive retired (hierarchical assay_block owns hospital_assays).
	if s := archiveString(archive, "reagentSupplier"); s != "" {
		if err := md.UpsertSupply(l.ctx, hospitalID, s, "reagent_vendor", "", "", ""); err != nil {
			return err
		}
	}
	if s := archiveString(archive, "supplyChannel"); s != "" {
		if err := md.UpsertSupply(l.ctx, hospitalID, s, "channel", "", "", ""); err != nil {
			return err
		}
	}
	for fieldKey, role := range model.KnownRoleKeys {
		name := archiveString(archive, fieldKey)
		emp := ""
		if empKey, ok := model.RoleEmployeeNoKeys[fieldKey]; ok {
			emp = archiveString(archive, empKey)
		}
		if name != "" || emp != "" {
			if err := md.UpsertRoleAssignment(l.ctx, hospitalID, role, name, emp); err != nil {
				return err
			}
		}
	}
	return nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}
