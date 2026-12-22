package logic

import (
	"context"
	"strings"

	"mindray/internal/model"
	"mindray/internal/types"
)

// Interactive editing may retain existing associations. Historical writeback
// and reversal use the full dictionary directly, regardless of current status.
func validateAssaySelection(ctx context.Context, data model.MasterDataModel, codes, previous []string) error {
	pending := map[string]bool{}
	for _, raw := range codes {
		if code := strings.TrimSpace(raw); code != "" {
			pending[code] = true
		}
	}
	for _, code := range previous {
		delete(pending, code)
	}
	if len(pending) == 0 {
		return nil
	}
	tree, err := data.ListAssayTree(ctx)
	if err != nil {
		return ErrInternal
	}
	for len(tree) > 0 {
		node := tree[0]
		tree = tree[1:]
		if pending[node.Code] && node.Status == "inactive" {
			return NewCodeError(409, "检测项目已停用，请重新选择")
		}
		tree = append(tree, node.Children...)
	}
	return nil
}

func (l *EqaLogic) validateSubjectSelection(id int64, items []types.EqaParticipationItemInput) error {
	if len(items) == 0 {
		return nil
	}
	fields, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		return ErrInternal
	}
	disabled := map[string]bool{}
	for _, field := range fields {
		if field.Status == "inactive" {
			disabled[field.Code] = true
		}
	}
	if id > 0 && len(disabled) > 0 {
		prev, err := l.svcCtx.EqaModel.ListItems(l.ctx, id)
		if err != nil {
			return ErrInternal
		}
		for _, item := range prev {
			if item.Value {
				delete(disabled, item.FieldCode)
			}
		}
	}
	for _, item := range items {
		if item.Value && disabled[strings.TrimSpace(item.FieldCode)] {
			return NewCodeError(409, "科目已停用，请重新选择")
		}
	}
	return nil
}
