package logic

import (
	"context"
	"testing"

	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"
)

type catalogUsers struct {
	model.UserModel
	user model.User
}

func (u catalogUsers) FindById(context.Context, int64) (*model.User, error) { return &u.user, nil }

func TestCatalogRequiresCurrentAdmin(t *testing.T) {
	for _, tc := range []struct{ claim, role, status string }{
		{"admin", "collector", "approved"},
		{"admin", "admin", "rejected"},
		{"collector", "admin", "approved"},
	} {
		ctx := context.WithValue(context.WithValue(context.Background(), "role", tc.claim), "userId", int64(1))
		service := &svc.ServiceContext{UserModel: catalogUsers{user: model.User{Role: tc.role, Status: tc.status}}}
		l := NewCatalogLogic(ctx, service)
		if _, err := l.Impact(&types.CatalogImpactRequest{Domain: "eqa", Code: "test"}); HTTPStatus(err) != 403 {
			t.Fatal("impact exposed")
		}
		if _, err := l.History(&types.CatalogHistoryRequest{Domain: "assay"}); HTTPStatus(err) != 403 {
			t.Fatal("history exposed")
		}
		for _, action := range []string{"disable", "restore", "delete"} {
			if err := l.Change(&types.CatalogChangeRequest{Domain: "assay", Code: "test", Action: action}); HTTPStatus(err) != 403 {
				t.Fatal("allowed", action)
			}
		}
	}
}

type testCatalog struct{ model.MasterDataModel }

func (testCatalog) ListAssayTree(context.Context) ([]model.AssayTreeNode, error) {
	return []model.AssayTreeNode{{Code: "line", Status: "active", Children: []model.AssayTreeNode{
		{Code: "old", Status: "inactive"}, {Code: "new", Status: "active"},
	}}}, nil
}

func TestAssaySelectionKeepsPreviousInactiveCodes(t *testing.T) {
	ctx := context.Background()
	if err := validateAssaySelection(ctx, testCatalog{}, []string{"old", "new"}, []string{"old"}); err != nil {
		t.Fatal(err)
	}
	if err := validateAssaySelection(ctx, testCatalog{}, []string{"old", "new"}, nil); HTTPStatus(err) != 409 {
		t.Fatal("new inactive selection allowed")
	}
}
