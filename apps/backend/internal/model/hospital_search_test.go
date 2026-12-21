package model

import (
	"slices"
	"testing"
)

func TestHospitalSearchPatterns(t *testing.T) {
	for _, tc := range []struct {
		keyword string
		terms   []string
	}{
		{"安徽第一人民医院", []string{"%安%徽%第%一%人%民%医%院%"}},
		{"第一人民  安徽", []string{"%第%一%人%民%", "%安%徽%"}},
		{"A_%", []string{"%A%\\_%\\%%"}},
	} {
		_, got := hospitalSearchPatterns(tc.keyword)
		if !slices.Equal(got, tc.terms) {
			t.Errorf("%q: got %v, want %v", tc.keyword, got, tc.terms)
		}
	}
}
