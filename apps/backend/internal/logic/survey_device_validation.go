package logic

import (
	"strings"
)

var defaultDeviceSubFieldRequired = []string{"model", "serialNo", "installedAt", "enabledAt"}

var deviceSubFieldLabelMap = map[string]string{
	"brand":               "所属公司",
	"model":               "机型",
	"serialNo":            "序列号",
	"installedAt":         "安装日期",
	"enabledAt":           "到期时间",
	"usageLocation":       "使用位置",
	"assayLineCode":       "所属检测线",
	"itemCodes":           "检测细项覆盖",
	"reagentBrand":        "试剂品牌",
	"monthlySampleVolume": "月样本量",
	"deptHead":            "科室负责人",
	"channelCsa":          "渠道CSA",
	"serviceEvaluation":   "客户服务评价",
}

func deviceBlockRequiredKeys(configured []string, explicit bool) []string {
	if !explicit {
		return append([]string{}, defaultDeviceSubFieldRequired...)
	}
	allowed := map[string]struct{}{}
	for k := range deviceSubFieldLabelMap {
		allowed[k] = struct{}{}
	}
	seen := map[string]struct{}{}
	out := make([]string, 0, len(configured))
	for _, raw := range configured {
		k := strings.TrimSpace(raw)
		k = strings.TrimPrefix(k, "devices[].")
		if k == "" {
			continue
		}
		if _, ok := allowed[k]; !ok {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	return out
}

func devicePropLabel(key string) string {
	if v, ok := deviceSubFieldLabelMap[key]; ok {
		return v
	}
	return key
}

func devicePropFilled(row map[string]any, key string) bool {
	if row == nil {
		return false
	}
	v, ok := row[key]
	if !ok || v == nil {
		return false
	}
	if key == "itemCodes" {
		switch t := v.(type) {
		case []any:
			return len(t) > 0
		case []string:
			return len(t) > 0
		default:
			return anyToString(v) != ""
		}
	}
	return anyToString(v) != ""
}
