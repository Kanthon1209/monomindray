package logic

import (
	"context"
	"testing"
	"time"

	"mindray/internal/model"
	"mindray/internal/svc"
)

type eventUsers struct {
	model.UserModel
	role   string
	status string
}

func (u eventUsers) FindById(context.Context, int64) (*model.User, error) {
	return &model.User{Role: u.role, Status: u.status}, nil
}

type reviewEvents struct {
	model.SurveyModel
}

func (reviewEvents) ListSurveyReviewEvents(context.Context) ([]model.SurveyReviewEvent, error) {
	return []model.SurveyReviewEvent{
		{ID: 2, AssignmentID: 7, Reviewer: "B", Action: "unapproved", OccurredAt: time.Unix(10, 0)},
		{ID: 1, AssignmentID: 7, Reviewer: "A", Action: "approved", Note: "OK", OccurredAt: time.Unix(1, 0)},
	}, nil
}

func TestSurveyReviewEvents(t *testing.T) {
	ctx := context.WithValue(context.WithValue(context.Background(), "role", "admin"), "userId", int64(1))
	for _, u := range []eventUsers{{role: "collector", status: "approved"}, {role: "admin", status: "rejected"}} {
		if _, err := NewSurveyLogic(ctx, &svc.ServiceContext{UserModel: u}).ListSurveyReviewEvents(); HTTPStatus(err) != 403 {
			t.Fatal("inactive or non-admin user could read review events")
		}
	}
	sc := &svc.ServiceContext{UserModel: eventUsers{role: "admin", status: "approved"}, SurveyModel: reviewEvents{}}
	if _, err := NewSurveyLogic(context.WithValue(ctx, "role", "collector"), sc).ListSurveyReviewEvents(); HTTPStatus(err) != 403 {
		t.Fatal("collector token could read review events")
	}
	resp, err := NewSurveyLogic(ctx, sc).ListSurveyReviewEvents()
	if err != nil || len(resp.Items) != 2 {
		t.Fatal("expected both actions for the same assignment")
	}
	a, b := resp.Items[0], resp.Items[1]
	if a.Action != "unapproved" || a.AssignmentId != 7 || a.Reviewer != "B" ||
		b.Action != "approved" || b.Note != "OK" || a.OccurredAt == b.OccurredAt {
		t.Fatal("lost review history")
	}
}
