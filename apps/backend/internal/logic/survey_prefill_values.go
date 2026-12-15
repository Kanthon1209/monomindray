package logic

import (
	"strings"
)

func archiveLookup(archive map[string]any, key string) string {
	if archive == nil {
		return ""
	}
	for _, k := range []string{key, camelToSnakeKey(key), snakeToCamelKey(key)} {
		if v := formatPrefillValue(archive[k]); v != "" {
			return v
		}
	}
	return ""
}

func formatPrefillValue(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case []string:
		parts := make([]string, 0, len(t))
		for _, s := range t {
			s = strings.TrimSpace(s)
			if s != "" {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, "、")
	case []any:
		parts := make([]string, 0, len(t))
		for _, item := range t {
			switch item.(type) {
			case map[string]any:
				return ""
			}
			s := anyToString(item)
			if s != "" {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, "、")
	case map[string]any:
		return ""
	default:
		return anyToString(v)
	}
}

func camelToSnakeKey(s string) string {
	var b strings.Builder
	for i, r := range s {
		if r >= 'A' && r <= 'Z' {
			if i > 0 {
				b.WriteByte('_')
			}
			b.WriteRune(r - 'A' + 'a')
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

func snakeToCamelKey(s string) string {
	var b strings.Builder
	up := false
	for _, r := range s {
		if r == '_' {
			up = true
			continue
		}
		if up {
			if r >= 'a' && r <= 'z' {
				b.WriteRune(r - 'a' + 'A')
			} else {
				b.WriteRune(r)
			}
			up = false
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}
