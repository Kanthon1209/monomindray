package model

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

var (
	ErrCampaignNotAssignable   = errors.New("campaign is no longer assignable")
	ErrHospitalAlreadyAssigned = errors.New("hospital already assigned to campaign")
)

// Serialize additions and closure on the campaign row. Existing answers never enter the write set.
func (m *surveyModel) AddCampaignAssignments(ctx context.Context, c *SurveyCampaign, specs []SurveyAssignmentSpec) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Invalidate open editors even when an older client uses append-only allocation.
	tag, err := tx.Exec(ctx, `UPDATE survey_campaigns SET updated_at=NOW()
        WHERE id=$1 AND status='active' AND distribution_mode='hospital'`, c.Id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return ErrCampaignNotAssignable
	}
	if err := checkNewHospitals(ctx, tx, c.Id, specs); err != nil {
		return err
	}
	if err := insertCampaignAssignments(ctx, tx, c.Id, c, specs); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func checkNewHospitals(ctx context.Context, tx pgx.Tx, campaignID int64, specs []SurveyAssignmentSpec) error {
	if len(specs) > 0 {
		ids := make([]int64, len(specs))
		for i, spec := range specs {
			ids[i] = spec.HospitalID
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM survey_assignments
			WHERE campaign_id=$1 AND hospital_id=ANY($2::bigint[]))`, campaignID, ids).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return ErrHospitalAlreadyAssigned
		}
	}
	return nil
}

func IsCollectorChoice(mode string) bool {
	return mode == "collector_single" || mode == "collector_open"
}

func insertCampaignAssignments(ctx context.Context, tx pgx.Tx, id int64, c *SurveyCampaign, specs []SurveyAssignmentSpec) error {
	if _, err := tx.Exec(ctx, `
		INSERT INTO survey_campaign_members(campaign_id, assignee_id)
		SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`, id, c.MemberIDs); err != nil {
		return err
	}
	for _, spec := range specs {
		if spec.AssigneeID <= 0 {
			return fmt.Errorf("invalid assignment spec")
		}
		if !IsCollectorChoice(c.DistributionMode) && spec.HospitalID <= 0 {
			return fmt.Errorf("invalid assignment spec: hospital required")
		}
		var hospitalArg any
		if spec.HospitalID > 0 {
			hospitalArg = spec.HospitalID
		}
		var assignmentID int64
		err := tx.QueryRow(ctx, `
			INSERT INTO survey_assignments (campaign_id, assignee_id, hospital_id, status)
			VALUES ($1,$2,$3,'todo')
			RETURNING id`, id, spec.AssigneeID, hospitalArg).Scan(&assignmentID)
		if err != nil {
			return err
		}
		prefill := map[string]any{}
		for k, v := range c.Defaults {
			prefill[k] = v
		}
		for k, v := range spec.Prefill {
			prefill[k] = v
		}
		// devices[] is only seeded by the caller when the template schema
		// declares a repeat field named "devices" — do not force-inject here.
		answersJSON, err := json.Marshal(prefill)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
			VALUES ($1, $2, $3::jsonb, 'draft', $4)
			ON CONFLICT (assignment_id) DO NOTHING`,
			assignmentID, hospitalArg, answersJSON, spec.AssigneeID,
		); err != nil {
			return err
		}
	}
	return nil
}
