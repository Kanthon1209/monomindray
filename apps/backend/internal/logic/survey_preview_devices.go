package logic

import (
	"strings"
	"time"

	"mindray/internal/model"
	"mindray/internal/types"
)

type plannedPublishDevice struct {
	Skip                bool
	Model               string
	SerialNo            string
	Brand               string
	Category            string
	AssayLineCode       string
	ItemCodes           []string
	ServiceEvaluation   string
	UsageLocation       string
	ReagentBrand        string
	MonthlySampleVolume string
	DeptHead            string
	ChannelCsa          string
	Remark              string
	InstalledAt         *time.Time
	EnabledAt           *time.Time
	Status              string
}

func parsePublishDeviceRow(row map[string]any) (*plannedPublishDevice, error) {
	modelName := anyToString(row["model"])
	serial := anyToString(row["serialNo"])
	if modelName == "" && serial == "" && anyToString(row["assayLineCode"]) == "" {
		return &plannedPublishDevice{Skip: true}, nil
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
		return nil, NewCodeError(400, "设备「客户服务评价」不在可选范围内："+serviceEval)
	}
	usageLoc := firstNonEmpty(anyToString(row["usageLocation"]), anyToString(row["usage_location"]))
	reagentBrand := firstNonEmpty(anyToString(row["reagentBrand"]), anyToString(row["reagent_brand"]), anyToString(row["试剂品牌"]))
	monthlyVol := firstNonEmpty(anyToString(row["monthlySampleVolume"]), anyToString(row["monthly_sample_volume"]), anyToString(row["月样本量"]))
	deptHead := firstNonEmpty(anyToString(row["deptHead"]), anyToString(row["dept_head"]), anyToString(row["科室负责人"]))
	channelCsa := firstNonEmpty(anyToString(row["channelCsa"]), anyToString(row["channel_csa"]), anyToString(row["渠道CSA"]))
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
	return &plannedPublishDevice{
		Model: modelName, SerialNo: serial, Brand: brand, Category: cat,
		AssayLineCode: line, ItemCodes: itemCodes, ServiceEvaluation: serviceEval,
		UsageLocation: usageLoc, ReagentBrand: reagentBrand, MonthlySampleVolume: monthlyVol,
		DeptHead: deptHead, ChannelCsa: channelCsa, Remark: strings.Join(remarkParts, "；"),
		InstalledAt: installedAt, EnabledAt: enabledAt, Status: "active",
	}, nil
}

func (l *SurveyLogic) diffPlannedDevices(hospitalID int64, rows []map[string]any) ([]types.ApprovePreviewChange, error) {
	changes := []types.ApprovePreviewChange{}
	add := func(label, before, after string) {
		if previewValuesEqual(before, after) {
			return
		}
		changes = append(changes, types.ApprovePreviewChange{
			Group:  "设备",
			Label:  label,
			Before: previewDisplay(before),
			After:  previewDisplay(after),
		})
	}
	for _, row := range rows {
		planned, err := parsePublishDeviceRow(row)
		if err != nil {
			return nil, err
		}
		if planned == nil || planned.Skip {
			continue
		}
		who := strings.TrimSpace(planned.SerialNo)
		if who == "" {
			who = planned.Model
		}
		prefix := "设备「" + who + "」 / "
		var existing *model.Device
		if hospitalID > 0 && strings.TrimSpace(planned.SerialNo) != "" {
			existing, err = l.svcCtx.DeviceModel.FindByHospitalSerial(l.ctx, hospitalID, planned.SerialNo)
			if err != nil {
				l.Errorf("preview find device: %v", err)
				return nil, ErrInternal
			}
		}
		if existing == nil {
			add(prefix+"记录", "", "新增")
			add(prefix+"品牌", "", planned.Brand)
			add(prefix+"型号", "", planned.Model)
			add(prefix+"序列号", "", planned.SerialNo)
			add(prefix+"类别", "", planned.Category)
			add(prefix+"产品线", "", planned.AssayLineCode)
			add(prefix+"客户服务评价", "", planned.ServiceEvaluation)
			add(prefix+"使用位置", "", planned.UsageLocation)
			add(prefix+"试剂品牌", "", planned.ReagentBrand)
			add(prefix+"月样本量", "", planned.MonthlySampleVolume)
			add(prefix+"科室负责人", "", planned.DeptHead)
			add(prefix+"渠道CSA", "", planned.ChannelCsa)
			add(prefix+"启用日期", "", formatSnapDate(planned.EnabledAt))
			add(prefix+"装机日期", "", formatSnapDate(planned.InstalledAt))
			add(prefix+"备注", "", planned.Remark)
			add(prefix+"检测项目", "", joinCodes(planned.ItemCodes))
			continue
		}
		afterLine := existing.AssayLineCode
		if planned.AssayLineCode != "" {
			afterLine = planned.AssayLineCode
		}
		afterEval := existing.ServiceEvaluation
		if planned.ServiceEvaluation != "" {
			afterEval = planned.ServiceEvaluation
		}
		afterInstalled := existing.InstalledAt
		if planned.InstalledAt != nil {
			afterInstalled = planned.InstalledAt
		}
		afterEnabled := existing.EnabledAt
		if planned.EnabledAt != nil {
			afterEnabled = planned.EnabledAt
		}
		afterUsage := existing.UsageLocation
		if planned.UsageLocation != "" {
			afterUsage = planned.UsageLocation
		}
		afterReagent := existing.ReagentBrand
		if planned.ReagentBrand != "" {
			afterReagent = planned.ReagentBrand
		}
		afterVol := existing.MonthlySampleVolume
		if planned.MonthlySampleVolume != "" {
			afterVol = planned.MonthlySampleVolume
		}
		afterDept := existing.DeptHead
		if planned.DeptHead != "" {
			afterDept = planned.DeptHead
		}
		afterCsa := existing.ChannelCsa
		if planned.ChannelCsa != "" {
			afterCsa = planned.ChannelCsa
		}
		afterRemark := existing.Remark
		if planned.Remark != "" {
			afterRemark = planned.Remark
		}
		add(prefix+"品牌", existing.Brand, planned.Brand)
		add(prefix+"型号", existing.Model, planned.Model)
		add(prefix+"序列号", existing.SerialNo, planned.SerialNo)
		add(prefix+"类别", existing.Category, planned.Category)
		add(prefix+"产品线", existing.AssayLineCode, afterLine)
		add(prefix+"状态", existing.Status, "active")
		add(prefix+"客户服务评价", existing.ServiceEvaluation, afterEval)
		add(prefix+"使用位置", existing.UsageLocation, afterUsage)
		add(prefix+"试剂品牌", existing.ReagentBrand, afterReagent)
		add(prefix+"月样本量", existing.MonthlySampleVolume, afterVol)
		add(prefix+"科室负责人", existing.DeptHead, afterDept)
		add(prefix+"渠道CSA", existing.ChannelCsa, afterCsa)
		add(prefix+"启用日期", formatSnapDate(existing.EnabledAt), formatSnapDate(afterEnabled))
		add(prefix+"装机日期", formatSnapDate(existing.InstalledAt), formatSnapDate(afterInstalled))
		add(prefix+"备注", existing.Remark, afterRemark)
		add(prefix+"检测项目", joinCodes(existing.ItemCodes), joinCodes(planned.ItemCodes))
	}
	return changes, nil
}
