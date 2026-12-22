package logic

import (
	"encoding/json"
	"strings"

	"mindray/internal/authx"
	"mindray/internal/model"
	"mindray/internal/types"
)

func (l *EqaLogic) ListFields() (*types.EqaFieldTreeResponse, error) {
	if _, err := authx.UserIDFromCtx(l.ctx); err != nil {
		return nil, ErrUnauthorized
	}
	rows, err := l.svcCtx.EqaModel.ListFields(l.ctx)
	if err != nil {
		l.Errorf("list fields: %v", err)
		return nil, ErrInternal
	}
	return &types.EqaFieldTreeResponse{Items: buildFieldTree(rows)}, nil
}

func buildFieldTree(rows []model.FieldRegistry) []types.EqaFieldNode {
	type wrap struct {
		node     types.EqaFieldNode
		parent   string
		children []*wrap
	}
	all := make([]*wrap, 0, len(rows))
	byCode := map[string]*wrap{}
	for _, r := range rows {
		w := &wrap{node: toEqaFieldNode(&r)}
		w.parent = w.node.ParentCode
		all = append(all, w)
		byCode[r.Code] = w
	}
	roots := make([]*wrap, 0)
	for _, w := range all {
		if w.parent != "" {
			if p, ok := byCode[w.parent]; ok {
				p.children = append(p.children, w)
				continue
			}
		}
		roots = append(roots, w)
	}
	var flatten func(*wrap) types.EqaFieldNode
	flatten = func(w *wrap) types.EqaFieldNode {
		n := w.node
		n.Children = make([]types.EqaFieldNode, 0, len(w.children))
		for _, c := range w.children {
			n.Children = append(n.Children, flatten(c))
		}
		return n
	}
	out := make([]types.EqaFieldNode, 0, len(roots))
	for _, r := range roots {
		out = append(out, flatten(r))
	}
	return out
}

func toEqaFieldNode(r *model.FieldRegistry) types.EqaFieldNode {
	var enums []string
	_ = json.Unmarshal(r.EnumValues, &enums)
	if enums == nil {
		enums = []string{}
	}
	n := types.EqaFieldNode{
		Code: r.Code, Name: r.Name, ValueType: r.ValueType, Status: r.Status,
		EnumValues: enums, SortOrder: int64(r.SortOrder), UsageCount: r.UsageCount,
		Children: []types.EqaFieldNode{},
	}
	if r.ParentCode != nil {
		n.ParentCode = *r.ParentCode
	}
	return n
}

func (l *EqaLogic) CreateField(req *types.EqaFieldUpsertRequest) (*types.EqaFieldResponse, error) {
	actor, err := approvedAdminID(l.ctx, l.svcCtx)
	if err != nil {
		return nil, err
	}
	f, err := l.svcCtx.EqaModel.CreateField(l.ctx, actor, model.FieldRegistryInput{
		Code: req.Code, Name: req.Name, ValueType: req.ValueType,
		ParentCode: req.ParentCode, EnumValues: req.EnumValues, SortOrder: req.SortOrder,
	})
	if err != nil {
		msg := err.Error()
		if strings.Contains(msg, "duplicate") || strings.Contains(msg, "unique") {
			return nil, NewCodeError(409, "科目编码已存在")
		}
		if strings.Contains(msg, "不能") || strings.Contains(msg, "必须") ||
			strings.Contains(msg, "不存在") || strings.Contains(msg, "无效") {
			return nil, NewCodeError(400, msg)
		}
		return nil, catalogError(l.ctx, err)
	}
	return &types.EqaFieldResponse{Field: toEqaFieldNode(f)}, nil
}

func (l *EqaLogic) UpdateField(code string, req *types.EqaFieldUpsertRequest) (*types.EqaFieldResponse, error) {
	actor, err := approvedAdminID(l.ctx, l.svcCtx)
	if err != nil {
		return nil, err
	}
	code = strings.TrimSpace(code)
	if code == "" {
		return nil, NewCodeError(400, "编码不能为空")
	}
	f, err := l.svcCtx.EqaModel.UpdateField(l.ctx, actor, code, model.FieldRegistryInput{
		Code: req.Code, Name: req.Name, ValueType: req.ValueType,
		ParentCode: req.ParentCode, EnumValues: req.EnumValues, SortOrder: req.SortOrder,
	})
	if err != nil {
		msg := err.Error()
		if strings.Contains(msg, "不能") || strings.Contains(msg, "必须") ||
			strings.Contains(msg, "不存在") || strings.Contains(msg, "无效") {
			return nil, NewCodeError(400, msg)
		}
		return nil, catalogError(l.ctx, err)
	}
	if f == nil {
		return nil, NewCodeError(404, "科目不存在")
	}
	return &types.EqaFieldResponse{Field: toEqaFieldNode(f)}, nil
}
