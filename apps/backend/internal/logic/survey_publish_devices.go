package logic

import (
	"strings"
	"time"

	"mindray/internal/model"
)

func (l *SurveyLogic) publishDevices(reviewerID, hospitalID int64, rows []map[string]any) error {
	for _, row := range rows {
		modelName := anyToString(row["model"])
		serial := anyToString(row["serialNo"])
		if modelName == "" && serial == "" && anyToString(row["assayLineCode"]) == "" {
			continue
		}
		if modelName == "" {
			modelName = "未知机型"
		}
		brand := firstNonEmpty(anyToString(row["brand"]), anyToString(row["company"]), "迈瑞")
		line := strings.TrimSpace(anyToString(row["assayLineCode"]))
		if line == "" {
			line = strings.TrimSpace(anyToString(row["lineCode"]))
		}
		cat := strings.TrimSpace(anyToString(row["category"]))
		if cat == "" {
			cat = model.CategoryFromAssayLine(line)
		}
		if cat == "" {
			cat = "immuno"
		}
		itemCodes := anyToStringSlice(row["itemCodes"])
		if len(itemCodes) == 0 {
			itemCodes = anyToStringSlice(row["codes"])
		}
		serviceEval := firstNonEmpty(
			anyToString(row["serviceEvaluation"]),
			anyToString(row["service_evaluation"]),
			anyToString(row["客户服务评价"]),
		)
		if !model.IsAllowedEnum(serviceEval, model.DeviceServiceEvaluationEnum) {
			return NewCodeError(400, "设备「客户服务评价」不在可选范围内："+serviceEval)
		}

		usageLoc := firstNonEmpty(
			anyToString(row["usageLocation"]),
			anyToString(row["usage_location"]),
		)
		reagentBrand := firstNonEmpty(
			anyToString(row["reagentBrand"]),
			anyToString(row["reagent_brand"]),
			anyToString(row["试剂品牌"]),
		)
		monthlyVol := firstNonEmpty(
			anyToString(row["monthlySampleVolume"]),
			anyToString(row["monthly_sample_volume"]),
			anyToString(row["月样本量"]),
		)
		deptHead := firstNonEmpty(
			anyToString(row["deptHead"]),
			anyToString(row["dept_head"]),
			anyToString(row["科室负责人"]),
		)
		channelCsa := firstNonEmpty(
			anyToString(row["channelCsa"]),
			anyToString(row["channel_csa"]),
			anyToString(row["渠道CSA"]),
		)
		remarkParts := []string{}
		if vol := anyToString(row["mindraySampleVolume"]); vol != "" {
			remarkParts = append(remarkParts, "迈瑞标本量:"+vol)
		}
		if oa := anyToString(row["otherAnalyzers"]); oa != "" {
			remarkParts = append(remarkParts, "其它发光仪:"+oa)
		}
		if r := anyToString(row["remark"]); r != "" {
			remarkParts = append(remarkParts, r)
		}
		remark := strings.Join(remarkParts, "；")

		var installedAt *time.Time
		if raw := anyToString(row["installedAt"]); raw != "" {
			if t, err := parseFlexibleDate(raw); err == nil {
				installedAt = &t
			}
		}
		var enabledAt *time.Time
		if raw := firstNonEmpty(anyToString(row["enabledAt"]), anyToString(row["enabled_at"])); raw != "" {
			if t, err := parseFlexibleDate(raw); err == nil {
				enabledAt = &t
			}
		}

		existing, err := l.svcCtx.DeviceModel.FindByHospitalSerial(l.ctx, hospitalID, serial)
		if err != nil {
			l.Errorf("find device: %v", err)
			return ErrInternal
		}
		if existing == nil {
			_, err = l.svcCtx.DeviceModel.Insert(l.ctx, &model.Device{
				HospitalId: hospitalID, Brand: brand, Category: cat, AssayLineCode: line,
				Model: modelName, SerialNo: serial,
				Status: "active", InstalledAt: installedAt, EnabledAt: enabledAt,
				UsageLocation: usageLoc, Remark: remark,
				ServiceEvaluation: serviceEval,
				ReagentBrand:      reagentBrand, MonthlySampleVolume: monthlyVol,
				DeptHead: deptHead, ChannelCsa: channelCsa,
				ItemCodes: itemCodes,
				CreatedBy: ptrInt64(reviewerID), UpdatedBy: ptrInt64(reviewerID),
			})
			if err != nil {
				l.Errorf("insert device: %v", err)
				return NewCodeError(400, "写入设备失败："+modelName)
			}
			continue
		}
		existing.Brand = brand
		existing.Category = cat
		if line != "" {
			existing.AssayLineCode = line
		}
		existing.Model = modelName
		existing.ItemCodes = itemCodes
		if serviceEval != "" {
			existing.ServiceEvaluation = serviceEval
		}
		if installedAt != nil {
			existing.InstalledAt = installedAt
		}
		if enabledAt != nil {
			existing.EnabledAt = enabledAt
		}
		if usageLoc != "" {
			existing.UsageLocation = usageLoc
		}
		if reagentBrand != "" {
			existing.ReagentBrand = reagentBrand
		}
		if monthlyVol != "" {
			existing.MonthlySampleVolume = monthlyVol
		}
		if deptHead != "" {
			existing.DeptHead = deptHead
		}
		if channelCsa != "" {
			existing.ChannelCsa = channelCsa
		}
		if remark != "" {
			existing.Remark = remark
		}
		existing.Status = "active"
		existing.UpdatedBy = ptrInt64(reviewerID)
		if err := l.svcCtx.DeviceModel.Update(l.ctx, existing); err != nil {
			l.Errorf("update device: %v", err)
			return NewCodeError(400, "更新设备失败："+modelName)
		}
	}
	if err := l.svcCtx.DeviceModel.SyncHospitalAssaysFromDevices(l.ctx, hospitalID); err != nil {
		l.Errorf("sync assays from devices: %v", err)
		return NewCodeError(400, "同步设备检测项目失败")
	}
	return nil
}

// extractAllDeviceRows collects device rows from legacy key "devices" and any device_block answer.
func extractAllDeviceRows(answers map[string]any) []map[string]any {
	if answers == nil {
		return nil
	}
	out := extractDeviceAnswers(answers["devices"])
	for k, v := range answers {
		if k == "devices" {
			continue
		}
		m, ok := v.(map[string]any)
		if !ok {
			continue
		}
		if _, has := m["devices"]; has {
			out = append(out, extractDeviceAnswers(m)...)
		}
	}
	return out
}

func extractDeviceAnswers(raw any) []map[string]any {
	out := []map[string]any{}
	if raw == nil {
		return out
	}
	// device_block answer shape: { devices: [ {...}, ... ] }
	if m, ok := raw.(map[string]any); ok {
		if inner, has := m["devices"]; has {
			return extractDeviceAnswers(inner)
		}
		// single device row object
		if _, hasModel := m["model"]; hasModel {
			return []map[string]any{m}
		}
		return out
	}
	switch t := raw.(type) {
	case []any:
		for _, item := range t {
			if m, ok := item.(map[string]any); ok {
				out = append(out, m)
			}
		}
	case []map[string]any:
		return t
	}
	return out
}
