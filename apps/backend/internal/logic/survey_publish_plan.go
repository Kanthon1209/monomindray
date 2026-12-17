package logic

import (
	"encoding/json"
	"strings"

	"mindray/internal/model"
)

func (l *SurveyLogic) buildHospitalPublishPlan(a *model.SurveyAssignment, sub *model.SurveySubmission) (*hospitalPublishPlan, error) {
	var schema struct {
		Fields []surveySchemaField `json:"fields"`
	}
	if len(a.Schema) > 0 {
		_ = json.Unmarshal(a.Schema, &schema)
	}

	answers := sub.Answers
	if answers == nil {
		answers = map[string]any{}
	}

	cols := map[string]string{}
	archive := map[string]any{}
	attributes := map[string]string{}
	metrics := map[string]string{}

	applyTarget := func(target, key, value string) {
		value = strings.TrimSpace(value)
		if value == "" {
			return
		}
		target = strings.TrimSpace(target)
		setArchive := func(k string, v string) {
			switch k {
			case "customerLevel", "customer_level", "usageLocation", "usage_location":
				return
			}
			archive[k] = model.NormalizeArchiveValue(k, v)
		}
		switch {
		case strings.HasPrefix(target, "eqa."):
			return
		case strings.HasPrefix(target, "assay."):
			return
		case strings.HasPrefix(target, "hospital.attributes."):
			attrKey := strings.TrimPrefix(target, "hospital.attributes.")
			if attrKey == "usage_location" || attrKey == "usageLocation" {
				return
			}
			attributes[attrKey] = value
		case strings.HasPrefix(target, "hospital.metrics."):
			metrics[strings.TrimPrefix(target, "hospital.metrics.")] = value
		case strings.HasPrefix(target, "hospital.archive."):
			setArchive(strings.TrimPrefix(target, "hospital.archive."), value)
		case strings.HasPrefix(target, "hospital."):
			cols[strings.TrimPrefix(target, "hospital.")] = value
		case target == "":
			switch key {
			case "name", "province", "city", "district", "level", "type", "address", "remark",
				"customerCode", "region", "branchOffice":
				cols[key] = value
			case "hospital_name", "hospitalName", "customerName", "customer_name":
				if cols["name"] == "" {
					cols["name"] = value
				}
			case "devices", "eqa_year", "eqa_scope", "customer_level":
			default:
				if attrKey, ok := model.KnownAttributeKeys[key]; ok {
					attributes[attrKey] = value
					return
				}
				if metricKey, ok := model.KnownMetricKeys[key]; ok {
					metrics[metricKey] = value
					return
				}
			}
		default:
			return
		}
	}

	if len(schema.Fields) > 0 {
		for _, f := range schema.Fields {
			if strings.EqualFold(f.Type, "repeat") || strings.EqualFold(f.Type, "eqa_block") || strings.EqualFold(f.Type, "assay_block") || strings.EqualFold(f.Type, "device_block") {
				continue
			}
			applyTarget(f.Target, f.Key, answerString(answers, f.Key))
		}
	} else {
		for k, v := range answers {
			if k == "devices" {
				continue
			}
			applyTarget("", k, anyToString(v))
		}
	}

	name := strings.TrimSpace(cols["name"])
	if name == "" {
		name = archiveString(archive, "customerName")
	}
	if name == "" {
		name = extractHospitalNameFromAnswers(a.Schema, answers)
	}
	province := strings.TrimSpace(cols["province"])
	city := strings.TrimSpace(cols["city"])
	branchHint := firstNonEmpty(cols["branchOffice"], cols["branch_office"], archiveString(archive, "branchOffice"))

	var existing *model.Hospital
	var err error
	createNewForRenamedBound := false
	if a.HospitalId != nil && *a.HospitalId > 0 {
		existing, err = l.svcCtx.HospitalModel.FindById(l.ctx, *a.HospitalId)
		if err == nil && existing != nil && name != "" && !hospitalNamesEqual(existing.Name, name) {
			existing = nil
			createNewForRenamedBound = true
		}
	} else if sub.HospitalId != nil && *sub.HospitalId > 0 {
		existing, err = l.svcCtx.HospitalModel.FindById(l.ctx, *sub.HospitalId)
		if err == nil && existing != nil && name != "" && !hospitalNamesEqual(existing.Name, name) {
			existing = nil
		}
	}
	if !createNewForRenamedBound {
		if err == nil && existing == nil && name != "" && province != "" && city != "" {
			existing, err = l.svcCtx.HospitalModel.FindByNameProvinceCity(l.ctx, name, province, city)
		}
		if err == nil && existing == nil && name != "" {
			byName, findErr := l.svcCtx.HospitalModel.FindByName(l.ctx, name)
			if findErr != nil {
				err = findErr
			} else if byName != nil && (province == "" || strings.EqualFold(strings.TrimSpace(byName.Province), province)) {
				existing = byName
			}
		}
	}
	if err != nil {
		l.Errorf("find hospital for publish: %v", err)
		return nil, ErrInternal
	}
	if existing == nil {
		if err := validateNewSurveyHospitalName(name); err != nil {
			return nil, err
		}
		if name == "" {
			return nil, NewCodeError(400, "答卷缺少医院名称，且未绑定医院，无法写入看板")
		}
		if province == "" {
			province = defaultDashboardProvince
		}
		if city == "" {
			city = cityFromBranchOrDefault(branchHint, province)
		}
	} else {
		if name == "" {
			name = existing.Name
		}
		if province == "" {
			province = existing.Province
		}
		if city == "" {
			city = existing.City
		}
	}

	level := strings.TrimSpace(cols["level"])
	typ := strings.TrimSpace(cols["type"])
	if !isAllowedHospitalLevel(level) {
		level = ""
	}
	if !isAllowedHospitalType(typ) {
		typ = ""
	}
	if level == "" {
		if existing != nil && isAllowedHospitalLevel(existing.Level) {
			level = existing.Level
		} else {
			level = "二级甲等"
		}
	}
	if typ == "" {
		if existing != nil && isAllowedHospitalType(existing.Type) {
			typ = existing.Type
		} else {
			typ = "综合医院"
		}
	}

	mergedArchive := map[string]any{}
	if existing != nil && existing.Archive != nil {
		for k, v := range existing.Archive {
			mergedArchive[k] = v
		}
	}
	for k, v := range archive {
		mergedArchive[k] = v
	}

	deviceRows := extractAllDeviceRows(answers)
	otherAnalyzers := []string{}
	if s := archiveString(mergedArchive, "otherAnalyzers"); s != "" {
		otherAnalyzers = append(otherAnalyzers, s)
	}
	for _, drow := range deviceRows {
		if oa := anyToString(drow["otherAnalyzers"]); oa != "" {
			otherAnalyzers = append(otherAnalyzers, oa)
		}
	}
	if len(otherAnalyzers) > 0 {
		mergedArchive["otherAnalyzers"] = strings.Join(uniquePreserve(otherAnalyzers), "；")
	}
	mergedArchive = model.NormalizeArchive(mergedArchive)
	delete(mergedArchive, "customerLevel")
	delete(mergedArchive, "customer_level")
	delete(mergedArchive, "usageLocation")
	delete(mergedArchive, "usage_location")
	delete(mergedArchive, "mindrayProjects")
	delete(mergedArchive, "newProjects")
	delete(mergedArchive, "missingProjects")

	district := strings.TrimSpace(cols["district"])
	address := strings.TrimSpace(cols["address"])
	remark := strings.TrimSpace(cols["remark"])
	if remark == "" {
		remark = archiveString(mergedArchive, "archiveRemark")
	}
	customerCode := firstNonEmpty(cols["customerCode"], cols["customer_code"], archiveString(mergedArchive, "customerCode"))
	region := resolveRegionFromProvince(province, firstNonEmpty(cols["region"], archiveString(mergedArchive, "region")))
	if region != "" {
		mergedArchive["region"] = region
	}
	branchOffice := firstNonEmpty(cols["branchOffice"], cols["branch_office"], archiveString(mergedArchive, "branchOffice"))

	after := model.Hospital{
		Name: name, Province: province, City: city,
		District: district, Level: level, Type: typ, Status: "active",
		Address: address, Remark: remark, CustomerCode: customerCode,
		Region: region, BranchOffice: branchOffice, Archive: mergedArchive,
	}
	if existing != nil {
		after.Id = existing.Id
		if after.District == "" {
			after.District = existing.District
		}
		if after.Level == "" {
			after.Level = existing.Level
		}
		if after.Type == "" {
			after.Type = existing.Type
		}
		if after.Address == "" {
			after.Address = existing.Address
		}
		if after.Remark == "" {
			after.Remark = existing.Remark
		}
		if after.CustomerCode == "" {
			after.CustomerCode = existing.CustomerCode
		}
		if after.Region == "" {
			after.Region = existing.Region
		}
		if after.BranchOffice == "" {
			after.BranchOffice = existing.BranchOffice
		}
		if existing.Status != "" && after.Status == "" {
			after.Status = existing.Status
		}
	}

	return &hospitalPublishPlan{
		Existing:   existing,
		After:      after,
		Attributes: attributes,
		Metrics:    metrics,
		DeviceRows: deviceRows,
		Answers:    answers,
	}, nil
}

func (l *SurveyLogic) validatePublishPlan(plan *hospitalPublishPlan) error {
	if plan == nil {
		return nil
	}
	if stage, ok := plan.Attributes["customer_stage"]; ok && !model.IsAllowedEnum(stage, model.CustomerStageEnum) {
		return NewCodeError(400, "客户所在阶段不在可选范围内："+stage)
	}
	for _, row := range plan.DeviceRows {
		if _, err := parsePublishDeviceRow(row); err != nil {
			return err
		}
	}
	if _, _, err := l.planEqaWriteback(plan.Answers); err != nil {
		return err
	}
	return nil
}
