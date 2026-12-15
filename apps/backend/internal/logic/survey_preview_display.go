package logic

import (
	"sort"
	"strings"
)

func previewDisplay(v string) string {
	if strings.TrimSpace(v) == "" {
		return "（空）"
	}
	return strings.TrimSpace(v)
}

func previewValuesEqual(a, b string) bool {
	return strings.TrimSpace(a) == strings.TrimSpace(b)
}

func joinCodes(codes []string) string {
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
		out = append(out, c)
	}
	sort.Strings(out)
	return strings.Join(out, "、")
}

func skipArchiveDiffKey(k string) bool {
	switch strings.TrimSpace(k) {
	case "customerLevel", "customer_level", "usageLocation", "usage_location",
		"mindrayProjects", "newProjects", "missingProjects":
		return true
	}
	return false
}

func archiveFieldLabel(key string) string {
	switch key {
	case "customerName":
		return "客户名称"
	case "customerCode", "customer_code":
		return "客户编码"
	case "region":
		return "区域"
	case "branchOffice", "branch_office":
		return "分公司"
	case "otherAnalyzers":
		return "其它发光仪"
	case "reagentSupplier":
		return "试剂供应商"
	case "supplyChannel":
		return "供货渠道"
	case "archiveRemark":
		return "档案备注"
	default:
		if label := attributeFieldLabel(key); label != key {
			return label
		}
		return key
	}
}

func attributeFieldLabel(key string) string {
	switch key {
	case "customer_level", "customerLevel":
		return "客户等级"
	case "customer_stage", "customerStage":
		return "客户所在阶段"
	case "pending_issues", "pendingIssues":
		return "客户端待解决问题及需求"
	case "collector_name", "collectorName":
		return "采集者姓名"
	case "svip_level", "svipLevel":
		return "SVIP 等级"
	case "dual_major", "dualMajorCustomer":
		return "双科客户"
	case "sales_group", "groupName":
		return "销售小组"
	case "volume_direction", "volumeDirection":
		return "量级方向"
	case "dual_major_type", "dualMajorType":
		return "双科类型"
	case "dual_major_target", "dualMajorTarget":
		return "双科目标"
	case "customer_segment", "customerSegment":
		return "客户分群"
	case "segment_category", "segmentCategory":
		return "分群类别"
	default:
		return key
	}
}

func metricFieldLabel(key string) string {
	switch key {
	case "sample_volume_own":
		return "迈瑞标本量"
	case "sample_volume_total":
		return "总标本量"
	case "matching_rate":
		return "配套率"
	case "qc_vendor":
		return "质控厂家"
	case "qc_levels":
		return "质控水平"
	case "qc_cycle":
		return "质控周期"
	case "hospital_annual_revenue":
		return "医院年收入"
	case "iot_stock":
		return "物联网保有量"
	case "iot_forecast":
		return "物联网预测"
	case "iot_increment":
		return "物联网增量"
	case "iot_growth_rate":
		return "物联网增长率"
	case "reagent_revenue":
		return "试剂产出"
	case "reagent_revenue_target":
		return "试剂产出目标"
	default:
		return key
	}
}

func sortedKeys(set map[string]struct{}) []string {
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func sortedStringKeys(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
