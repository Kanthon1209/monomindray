package logic

import (
	"fmt"
	"strings"

	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *SurveyLogic) diffHospitalPublishPlan(plan *hospitalPublishPlan) ([]types.ApprovePreviewChange, error) {
	existing := plan.Existing
	changes := []types.ApprovePreviewChange{}

	add := func(group, label, before, after string) {
		if previewValuesEqual(before, after) {
			return
		}
		changes = append(changes, types.ApprovePreviewChange{
			Group:  group,
			Label:  label,
			Before: previewDisplay(before),
			After:  previewDisplay(after),
		})
	}

	add("基础信息", "客户名称", existing.Name, plan.After.Name)
	add("基础信息", "省份", existing.Province, plan.After.Province)
	add("基础信息", "城市", existing.City, plan.After.City)
	add("基础信息", "区县", existing.District, plan.After.District)
	add("基础信息", "医院等级", existing.Level, plan.After.Level)
	add("基础信息", "医院类型", existing.Type, plan.After.Type)
	add("基础信息", "状态", existing.Status, plan.After.Status)
	add("基础信息", "地址", existing.Address, plan.After.Address)
	add("基础信息", "备注", existing.Remark, plan.After.Remark)
	add("基础信息", "客户编码", existing.CustomerCode, plan.After.CustomerCode)
	add("基础信息", "区域", existing.Region, plan.After.Region)
	add("基础信息", "分公司", existing.BranchOffice, plan.After.BranchOffice)

	beforeArchive := existing.Archive
	if beforeArchive == nil {
		beforeArchive = map[string]any{}
	}
	afterArchive := plan.After.Archive
	if afterArchive == nil {
		afterArchive = map[string]any{}
	}
	archiveKeys := map[string]struct{}{}
	for k := range beforeArchive {
		if !skipArchiveDiffKey(k) {
			archiveKeys[k] = struct{}{}
		}
	}
	for k := range afterArchive {
		if !skipArchiveDiffKey(k) {
			archiveKeys[k] = struct{}{}
		}
	}
	for _, k := range sortedKeys(archiveKeys) {
		add("档案信息", archiveFieldLabel(k), archiveString(beforeArchive, k), archiveString(afterArchive, k))
	}

	beforeAttrs, err := l.svcCtx.MasterDataModel.ListAttributes(l.ctx, existing.Id)
	if err != nil {
		l.Errorf("preview list attributes: %v", err)
		return nil, ErrInternal
	}
	if beforeAttrs == nil {
		beforeAttrs = map[string]string{}
	}
	for _, k := range sortedStringKeys(plan.Attributes) {
		val := strings.TrimSpace(plan.Attributes[k])
		if val == "" {
			continue
		}
		add("客户属性", attributeFieldLabel(k), beforeAttrs[k], val)
	}

	year := model.CurrentMetricYear()
	beforeMetrics, err := l.svcCtx.MasterDataModel.ListMetrics(l.ctx, existing.Id, year)
	if err != nil {
		l.Errorf("preview list metrics: %v", err)
		return nil, ErrInternal
	}
	if beforeMetrics == nil {
		beforeMetrics = map[string]string{}
	}
	for _, k := range sortedStringKeys(plan.Metrics) {
		val := strings.TrimSpace(plan.Metrics[k])
		if val == "" {
			continue
		}
		add("年度指标", fmt.Sprintf("%d年 / %s", year, metricFieldLabel(k)), beforeMetrics[k], val)
	}

	deviceChanges, err := l.diffPlannedDevices(existing.Id, plan.DeviceRows)
	if err != nil {
		return nil, err
	}
	changes = append(changes, deviceChanges...)

	assayChanges, err := l.diffPlannedAssays(existing.Id, plan.Answers)
	if err != nil {
		return nil, err
	}
	changes = append(changes, assayChanges...)

	eqaChanges, err := l.diffPlannedEqa(existing.Id, plan.Answers)
	if err != nil {
		return nil, err
	}
	changes = append(changes, eqaChanges...)

	return changes, nil
}

func (l *SurveyLogic) diffPlannedAssays(hospitalID int64, answers map[string]any) ([]types.ApprovePreviewChange, error) {
	codes, ok := extractAssayBlockCodes(answers)
	if !ok {
		return nil, nil
	}
	beforeCodes, err := l.svcCtx.MasterDataModel.ListHospitalOwnAssayCodes(l.ctx, hospitalID)
	if err != nil {
		l.Errorf("preview list assays: %v", err)
		return nil, ErrInternal
	}
	beforeLabel, err := l.formatAssayCodes(beforeCodes)
	if err != nil {
		return nil, err
	}
	afterLabel, err := l.formatAssayCodes(codes)
	if err != nil {
		return nil, err
	}
	if previewValuesEqual(joinCodes(beforeCodes), joinCodes(codes)) {
		return nil, nil
	}
	return []types.ApprovePreviewChange{{
		Group:  "检测项目",
		Label:  "医院自有检测项目",
		Before: previewDisplay(beforeLabel),
		After:  previewDisplay(afterLabel),
	}}, nil
}

func (l *SurveyLogic) formatAssayCodes(codes []string) (string, error) {
	names := make([]string, 0, len(codes))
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
		label := c
		p, err := l.svcCtx.MasterDataModel.GetAssayProjectByCode(l.ctx, c)
		if err != nil {
			l.Errorf("preview assay code: %v", err)
			return "", ErrInternal
		}
		if p != nil && strings.TrimSpace(p.Name) != "" {
			label = p.Name
		}
		names = append(names, label)
	}
	return strings.Join(names, "、"), nil
}
