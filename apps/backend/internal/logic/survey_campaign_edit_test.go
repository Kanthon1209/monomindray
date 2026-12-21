package logic

import (
	"context"
	"strings"
	"testing"
	"time"

	"mindray/internal/model"
	"mindray/internal/svc"
	"mindray/internal/types"
)

func TestValidateCampaignEdits(t *testing.T) {
	type request = types.UpdateSurveyCampaignRequest
	transfer := types.SurveyCampaignTransfer{AssignmentId: 7, AssigneeId: 9}
	valid := request{Title: "  " + strings.Repeat("院", 200) + " ", Transfers: []types.SurveyCampaignTransfer{transfer}, Removals: []int64{8}}
	if err := validateCampaignEdits(&valid); err != nil || valid.Title != strings.Repeat("院", 200) {
		t.Fatalf("valid edit rejected or not trimmed: %v", err)
	}
	for name, req := range map[string]request{
		"blank":               {Title: "  "},
		"too long":            {Title: strings.Repeat("院", 201)},
		"duplicate transfer":  {Title: "test", Transfers: []types.SurveyCampaignTransfer{transfer, transfer}},
		"missing collector":   {Title: "test", Transfers: []types.SurveyCampaignTransfer{{AssignmentId: 7}}},
		"duplicate removal":   {Title: "test", Removals: []int64{7, 7}},
		"invalid removal":     {Title: "test", Removals: []int64{0}},
		"transfer and remove": {Title: "test", Transfers: []types.SurveyCampaignTransfer{transfer}, Removals: []int64{7}},
	} {
		t.Run(name, func(t *testing.T) {
			if validateCampaignEdits(&req) == nil {
				t.Fatal("invalid edit accepted")
			}
		})
	}
}

type campaignEditStore struct {
	model.SurveyModel
	campaign model.SurveyCampaign
	writes   int
}

func (s *campaignEditStore) FindCampaignById(context.Context, int64) (*model.SurveyCampaign, error) {
	c := s.campaign
	return &c, nil
}
func (s *campaignEditStore) ListAssignmentsByCampaigns(context.Context, []int64) ([]model.SurveyAssignment, error) {
	return nil, nil
}
func (s *campaignEditStore) UpdateCampaign(_ context.Context, c *model.SurveyCampaign, edits model.CampaignEdits) error {
	s.writes++
	if len(edits.Additions)+len(edits.Transfers)+len(edits.Removals) > 0 {
		return model.ErrAssignmentStarted
	}
	s.campaign.Title = c.Title
	s.campaign.UpdatedAt = s.campaign.UpdatedAt.Add(time.Microsecond)
	return nil
}

func TestRenameCampaign(t *testing.T) {
	store := &campaignEditStore{campaign: model.SurveyCampaign{Id: 1, Title: "before", Status: "active", DistributionMode: "hospital", UpdatedAt: time.Unix(10, 1000)}}
	sc := &svc.ServiceContext{SurveyModel: store}
	admin := NewSurveyLogic(context.WithValue(context.Background(), "role", "admin"), sc)
	req := types.UpdateSurveyCampaignRequest{Title: "after", Revision: toSurveyCampaignInfo(&store.campaign, nil).Revision}
	if _, err := NewSurveyLogic(context.Background(), sc).UpdateCampaign(1, &req); err == nil {
		t.Fatal("non-admin edit allowed")
	}
	got, err := admin.UpdateCampaign(1, &req)
	if err != nil || got.Campaign.Title != "after" || got.Campaign.Revision == req.Revision {
		t.Fatalf("rename failed: %v", err)
	}
	if _, err := admin.UpdateCampaign(1, &req); err == nil {
		t.Fatal("stale revision accepted")
	}
	req.Revision = got.Campaign.Revision
	store.campaign.Status = "closed"
	if _, err := admin.UpdateCampaign(1, &req); err == nil {
		t.Fatal("closed campaign edited")
	}
	store.campaign.Status = "active"
	store.campaign.DistributionMode = "collector_open"
	if _, err := admin.UpdateCampaign(1, &req); err == nil {
		t.Fatal("free collection edited")
	}
	if store.writes != 1 {
		t.Fatalf("unexpected writes: %d", store.writes)
	}
}
