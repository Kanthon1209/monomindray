package model

import (
	"encoding/json"
	"fmt"
	"strings"
)

func decodeStringMap(raw []byte) (map[string]string, error) {
	out := map[string]string{}
	if len(raw) == 0 {
		return out, nil
	}
	generic := map[string]any{}
	if err := json.Unmarshal(raw, &generic); err != nil {
		return nil, err
	}
	for k, v := range generic {
		out[k] = anyToTrimmedString(v)
	}
	return out, nil
}

func decodeAnswers(raw []byte) (map[string]any, error) {
	out := map[string]any{}
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func anyToTrimmedString(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case float64:
		return strings.TrimSpace(fmt.Sprintf("%v", t))
	case bool:
		if t {
			return "true"
		}
		return "false"
	default:
		s := strings.TrimSpace(fmt.Sprint(t))
		if s == "<nil>" {
			return ""
		}
		return s
	}
}
