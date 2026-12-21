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
	var active bool
	err = tx.QueryRow(ctx, `
		SELECT status='active' AND distribution_mode='hospital'
		FROM survey_campaigns WHERE id=$1 FOR UPDATE`, c.Id).Scan(&active)
	if err == pgx.ErrNoRows || (err == nil && !active) {
		return ErrCampaignNotAssignable
	}
	if err != nil {
		return err
	}
	if len(specs) > 0 {
		ids := make([]int64, len(specs))
		for i, spec := range specs {
			ids[i] = spec.HospitalID
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM survey_assignments
			WHERE campaign_id=$1 AND hospital_id=ANY($2::bigint[]))`, c.Id, ids).Scan(&exists); err != nil {
			return err
		}
		if exists {
			return ErrHospitalAlreadyAssigned
		}
	}
	if err := insertCampaignAssignments(ctx, tx, c.Id, c, specs); err != nil {
		return err
	}
	return tx.Commit(ctx)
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
