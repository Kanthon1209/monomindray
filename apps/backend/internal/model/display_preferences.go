package model

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

type DisplayPreferences struct {
	ShowUnsetStageCustomers bool
	ShowSubmissionLog       bool
}

func scanDisplayPreferences(row pgx.Row) (*DisplayPreferences, error) {
	var prefs DisplayPreferences
	err := row.Scan(&prefs.ShowUnsetStageCustomers, &prefs.ShowSubmissionLog)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &prefs, err
}

// Check current permissions in the same statement, even for a previously issued admin token.
func (m *userModel) GetDisplayPreferences(ctx context.Context, id int64) (*DisplayPreferences, error) {
	return scanDisplayPreferences(m.conn.QueryRow(ctx, `SELECT show_unset_stage_customers, show_submission_log
		FROM users WHERE id=$1 AND role='admin' AND status='approved'`, id))
}

func (m *userModel) UpdateDisplayPreferences(ctx context.Context, id int64, unset, log *bool) (*DisplayPreferences, error) {
	return scanDisplayPreferences(m.conn.QueryRow(ctx, `UPDATE users SET
		show_unset_stage_customers=COALESCE($2, show_unset_stage_customers),
		show_submission_log=COALESCE($3, show_submission_log)
		WHERE id=$1 AND role='admin' AND status='approved'
		RETURNING show_unset_stage_customers, show_submission_log`, id, unset, log))
}
