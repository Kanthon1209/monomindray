package model

import (
	"context"
	"time"
)

type SurveyReviewEvent struct {
	ID, AssignmentID       int64
	Reviewer, Action, Note string
	OccurredAt             time.Time
}

func (m *surveyModel) ListSurveyReviewEvents(ctx context.Context) ([]SurveyReviewEvent, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT e.id, s.assignment_id, COALESCE(NULLIF(TRIM(u.name), ''), '未知审核人'),
		       e.action, e.note, e.occurred_at
		FROM survey_review_events e
		JOIN survey_submissions s ON s.id=e.submission_id
		JOIN survey_assignments a ON a.id=s.assignment_id
		JOIN survey_campaigns c ON c.id=a.campaign_id
		LEFT JOIN users u ON u.id=e.reviewer_id
		WHERE a.status <> 'cancelled' AND c.status <> 'draft'
		ORDER BY e.occurred_at DESC, e.id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var events []SurveyReviewEvent
	for rows.Next() {
		var e SurveyReviewEvent
		if err := rows.Scan(&e.ID, &e.AssignmentID, &e.Reviewer, &e.Action, &e.Note, &e.OccurredAt); err != nil {
			return nil, err
		}
		events = append(events, e)
	}
	return events, rows.Err()
}
