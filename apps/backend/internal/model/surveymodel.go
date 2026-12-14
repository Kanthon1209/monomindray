package model

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type SurveyTemplate struct {
	Id          int64
	Code        string
	Title       string
	Description string
	Schema      json.RawMessage
	Version     int
	Status      string
	CreatedBy   *int64
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

type SurveyCampaign struct {
	Id               int64
	TemplateId       int64
	Title            string
	Description      string
	DueAt            *time.Time
	Status           string
	CreatedBy        *int64
	CreatedAt        time.Time
	UpdatedAt        time.Time
	Defaults         map[string]string
	LockedKeys       []string
	DistributionMode string
	TemplateCode       string
	TemplateTitle      string
	AssignmentCount    int
	ApprovedCount      int
	PendingReviewCount int
	RejectedCount      int
	OpenSlotCount      int
	AssigneeNames      []string
}

type SurveyAssignment struct {
	Id               int64
	CampaignId       int64
	AssigneeId       int64
	HospitalId       *int64
	HospitalName     string
	Status           string
	CreatedAt        time.Time
	UpdatedAt        time.Time
	CampaignTitle    string
	CampaignStatus   string
	DueAt            *time.Time
	CampaignDefaults map[string]string
	LockedKeys       []string
	AssigneeName     string
	AssigneeEmail    string
	TemplateId       int64
	TemplateCode     string
	TemplateTitle    string
	Schema           json.RawMessage
	SubmissionId     *int64
	SubmissionStatus string
}

type SurveySubmission struct {
	Id             int64
	AssignmentId   int64
	HospitalId     *int64
	HospitalName   string
	Answers        map[string]any
	Schema         json.RawMessage
	Status         string
	CollectedBy    *int64
	SubmittedAt    *time.Time
	ReviewedBy     *int64
	ReviewedAt     *time.Time
	ReviewNote     string
	CreatedAt      time.Time
	UpdatedAt      time.Time
	CampaignTitle  string
	AssigneeName   string
	AssigneeEmail  string
	CollectorName  string
}

type SurveyAssignmentSpec struct {
	AssigneeID int64
	HospitalID int64 // 0 ⇒ open assignment (hospital_id NULL); collector picks later
	Prefill    map[string]any
}

type SurveyCampaignFilter struct {
	Status string
	Limit  int
	Offset int
}

type SurveyAssignmentFilter struct {
	AssigneeId int64
	Status     string
	Limit      int
	Offset     int
}

type SurveySubmissionFilter struct {
	Status string
	Limit  int
	Offset int
}

type SurveyModel interface {
	ListTemplates(ctx context.Context, activeOnly bool) ([]SurveyTemplate, error)
	FindTemplateById(ctx context.Context, id int64) (*SurveyTemplate, error)
	FindTemplateByCode(ctx context.Context, code string) (*SurveyTemplate, error)
	CreateTemplate(ctx context.Context, t *SurveyTemplate) (*SurveyTemplate, error)
	UpdateTemplate(ctx context.Context, id int64, title, description, status string, schema json.RawMessage, bumpVersion bool) (*SurveyTemplate, error)
	ArchiveTemplate(ctx context.Context, id int64) (*SurveyTemplate, error)
	CountCampaignsByTemplate(ctx context.Context, templateID int64, statuses []string) (int64, error)

	CreateCampaignWithAssignments(ctx context.Context, c *SurveyCampaign, specs []SurveyAssignmentSpec) (int64, error)
	ListCampaigns(ctx context.Context, f SurveyCampaignFilter) ([]SurveyCampaign, int64, error)
	FindCampaignById(ctx context.Context, id int64) (*SurveyCampaign, error)
	ListCollectorProgress(ctx context.Context) ([]CollectorProgress, error)
	ListCollectorProgressExport(ctx context.Context) ([]CollectorProgress, []CollectorProgressDetail, error)
	ListAssignmentsByCampaign(ctx context.Context, campaignID int64) ([]SurveyAssignment, error)
	CloseCampaign(ctx context.Context, id int64) error
	DeleteCampaign(ctx context.Context, id int64) error

	ListAssignments(ctx context.Context, f SurveyAssignmentFilter) ([]SurveyAssignment, int64, error)
	FindAssignmentById(ctx context.Context, id int64) (*SurveyAssignment, error)
	UpdateAssignmentStatus(ctx context.Context, id int64, status string) error

	FindSubmissionByAssignment(ctx context.Context, assignmentID int64) (*SurveySubmission, error)
	UpsertDraft(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error)
	Submit(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error)
	ListSubmissions(ctx context.Context, f SurveySubmissionFilter) ([]SurveySubmission, int64, error)
	FindSubmissionById(ctx context.Context, id int64) (*SurveySubmission, error)
	ReviewSubmission(ctx context.Context, id, reviewerID int64, status, note string) error
	// UpdateSubmittedAnswers overwrites answers on a still-pending (status=submitted)
	// row. On the first admin edit, original_answers is snapshotted from the previous
	// answers so the collector version is kept. Status / collected_by / submitted_at
	// are left unchanged.
	UpdateSubmittedAnswers(ctx context.Context, id int64, answers map[string]any) error
	SetSubmissionHospital(ctx context.Context, submissionID, hospitalID int64) error
	SetApprovalSnapshot(ctx context.Context, id int64, snapshot json.RawMessage) error
	FindApprovalSnapshot(ctx context.Context, id int64) (json.RawMessage, error)
	// UnapproveSubmission reopens an approved row as submitted, restores
	// collector answers from original_answers when present, clears review
	// fields, and sets hospital_id to previous (nil clears it).
	UnapproveSubmission(ctx context.Context, id int64, hospitalID *int64) error
	CountLaterApprovedOnHospital(ctx context.Context, hospitalID, excludeID int64, after *time.Time) (int64, error)
	CountSubmissionsByHospital(ctx context.Context, hospitalID, excludeID int64) (int64, error)
	CountAssignmentsByHospital(ctx context.Context, hospitalID int64) (int64, error)
	// CreateOpenAssignment inserts a hospital-unbound todo task + empty draft for multi-fill.
	CreateOpenAssignment(ctx context.Context, campaignID, assigneeID int64) (int64, error)
}

type surveyModel struct{ conn *pgxpool.Pool }

func NewSurveyModel(conn *pgxpool.Pool) SurveyModel {
	return &surveyModel{conn: conn}
}

func (m *surveyModel) ListTemplates(ctx context.Context, activeOnly bool) ([]SurveyTemplate, error) {
	q := `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates`
	args := []any{}
	if activeOnly {
		q += ` WHERE status = 'active'`
	}
	q += ` ORDER BY id`
	rows, err := m.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SurveyTemplate, 0)
	for rows.Next() {
		t, err := scanTemplate(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (m *surveyModel) FindTemplateById(ctx context.Context, id int64) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates WHERE id=$1`, id)
	return scanTemplate(row)
}

func (m *surveyModel) FindTemplateByCode(ctx context.Context, code string) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		SELECT id, code, title, description, schema, version, status, created_by, created_at, updated_at
		FROM survey_templates WHERE code=$1`, code)
	return scanTemplate(row)
}

func (m *surveyModel) CreateTemplate(ctx context.Context, t *SurveyTemplate) (*SurveyTemplate, error) {
	if len(t.Schema) == 0 {
		t.Schema = json.RawMessage(`{"fields":[],"sections":["未分组"]}`)
	}
	status := t.Status
	if status == "" {
		status = "active"
	}
	row := m.conn.QueryRow(ctx, `
		INSERT INTO survey_templates (code, title, description, schema, version, status, created_by)
		VALUES ($1, $2, $3, $4::jsonb, 1, $5, $6)
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`,
		t.Code, t.Title, t.Description, []byte(t.Schema), status, t.CreatedBy,
	)
	return scanTemplate(row)
}

func (m *surveyModel) UpdateTemplate(
	ctx context.Context,
	id int64,
	title, description, status string,
	schema json.RawMessage,
	bumpVersion bool,
) (*SurveyTemplate, error) {
	if len(schema) == 0 {
		schema = json.RawMessage(`{"fields":[]}`)
	}
	versionExpr := "version"
	if bumpVersion {
		versionExpr = "version + 1"
	}
	row := m.conn.QueryRow(ctx, fmt.Sprintf(`
		UPDATE survey_templates
		SET title = $2,
		    description = $3,
		    status = $4,
		    schema = $5::jsonb,
		    version = %s,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`, versionExpr),
		id, title, description, status, []byte(schema),
	)
	return scanTemplate(row)
}


func (m *surveyModel) ArchiveTemplate(ctx context.Context, id int64) (*SurveyTemplate, error) {
	row := m.conn.QueryRow(ctx, `
		UPDATE survey_templates
		SET status = 'archived',
		    updated_at = NOW()
		WHERE id = $1
		RETURNING id, code, title, description, schema, version, status, created_by, created_at, updated_at`, id)
	return scanTemplate(row)
}

func (m *surveyModel) CountCampaignsByTemplate(ctx context.Context, templateID int64, statuses []string) (int64, error) {
	q := `SELECT COUNT(*) FROM survey_campaigns WHERE template_id = $1`
	args := []any{templateID}
	if len(statuses) > 0 {
		ph := make([]string, 0, len(statuses))
		for _, s := range statuses {
			args = append(args, s)
			ph = append(ph, fmt.Sprintf("$%d", len(args)))
		}
		q += ` AND status IN (` + strings.Join(ph, ",") + `)`
	}
	var n int64
	err := m.conn.QueryRow(ctx, q, args...).Scan(&n)
	return n, err
}

func scanTemplate(row pgx.Row) (*SurveyTemplate, error) {
	var t SurveyTemplate
	var schema []byte
	err := row.Scan(&t.Id, &t.Code, &t.Title, &t.Description, &schema, &t.Version, &t.Status, &t.CreatedBy, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	t.Schema = json.RawMessage(schema)
	return &t, nil
}

func (m *surveyModel) CreateCampaignWithAssignments(ctx context.Context, c *SurveyCampaign, specs []SurveyAssignmentSpec) (int64, error) {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	if c.Defaults == nil {
		c.Defaults = map[string]string{}
	}
	if c.LockedKeys == nil {
		c.LockedKeys = []string{}
	}
	defaultsJSON, err := json.Marshal(c.Defaults)
	if err != nil {
		return 0, err
	}
	lockedJSON, err := json.Marshal(c.LockedKeys)
	if err != nil {
		return 0, err
	}

	mode := strings.TrimSpace(c.DistributionMode)
	if mode == "" {
		mode = "hospital"
	}
	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_campaigns (template_id, title, description, due_at, status, created_by, defaults, locked_keys, distribution_mode)
		VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) RETURNING id`,
		c.TemplateId, c.Title, c.Description, c.DueAt, c.Status, c.CreatedBy, defaultsJSON, lockedJSON, mode,
	).Scan(&id)
	if err != nil {
		return 0, err
	}
	for _, spec := range specs {
		if spec.AssigneeID <= 0 {
			return 0, fmt.Errorf("invalid assignment spec")
		}
		if mode == "hospital" && spec.HospitalID <= 0 {
			return 0, fmt.Errorf("invalid assignment spec: hospital required")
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
			return 0, err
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
			return 0, err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
			VALUES ($1, $2, $3::jsonb, 'draft', $4)
			ON CONFLICT (assignment_id) DO NOTHING`,
			assignmentID, hospitalArg, answersJSON, spec.AssigneeID,
		); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return id, nil
}

func (m *surveyModel) ListCampaigns(ctx context.Context, f SurveyCampaignFilter) ([]SurveyCampaign, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("c.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_campaigns c WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(`
		SELECT c.id, c.template_id, c.title, c.description, c.due_at, c.status, c.created_by, c.created_at, c.updated_at,
		       COALESCE(c.defaults, '{}'::jsonb), COALESCE(c.locked_keys, '[]'::jsonb),
		       COALESCE(c.distribution_mode, 'hospital'),
		       COALESCE(t.code,''), COALESCE(t.title,''),
		       (SELECT COUNT(*)::INT FROM survey_assignments a WHERE a.campaign_id = c.id),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'approved'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'submitted'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'rejected'),
		       (SELECT COUNT(*)::INT FROM survey_assignments a
		          LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		          WHERE a.campaign_id = c.id
		            AND a.status = 'todo'
		            AND (s.id IS NULL OR s.status = 'draft')
		            AND a.hospital_id IS NULL
		            AND EXISTS (
		              SELECT 1
		              FROM survey_assignments a2
		              JOIN survey_submissions s2 ON s2.assignment_id = a2.id
		              WHERE a2.campaign_id = a.campaign_id
		                AND a2.assignee_id = a.assignee_id
		                AND a2.id <> a.id
		                AND s2.status IN ('submitted', 'approved', 'rejected')
		            )),
		       COALESCE((
		         SELECT array_agg(x ORDER BY x)
		         FROM (
		           SELECT DISTINCT COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知') AS x
		           FROM survey_assignments a
		           LEFT JOIN users u ON u.id = a.assignee_id
		           WHERE a.campaign_id = c.id
		         ) s
		       ), '{}'::text[])
		FROM survey_campaigns c
		LEFT JOIN survey_templates t ON t.id = c.template_id
		WHERE %s
		ORDER BY c.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveyCampaign, 0)
	for rows.Next() {
		c, err := scanCampaign(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *c)
	}
	return items, total, rows.Err()
}

func (m *surveyModel) FindCampaignById(ctx context.Context, id int64) (*SurveyCampaign, error) {
	row := m.conn.QueryRow(ctx, `
		SELECT c.id, c.template_id, c.title, c.description, c.due_at, c.status, c.created_by, c.created_at, c.updated_at,
		       COALESCE(c.defaults, '{}'::jsonb), COALESCE(c.locked_keys, '[]'::jsonb),
		       COALESCE(c.distribution_mode, 'hospital'),
		       COALESCE(t.code,''), COALESCE(t.title,''),
		       (SELECT COUNT(*)::INT FROM survey_assignments a WHERE a.campaign_id = c.id),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'approved'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'submitted'),
		       (SELECT COUNT(*)::INT FROM survey_submissions s
		          JOIN survey_assignments a ON a.id = s.assignment_id
		          WHERE a.campaign_id = c.id AND s.status = 'rejected'),
		       (SELECT COUNT(*)::INT FROM survey_assignments a
		          LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		          WHERE a.campaign_id = c.id
		            AND a.status = 'todo'
		            AND (s.id IS NULL OR s.status = 'draft')
		            AND a.hospital_id IS NULL
		            AND EXISTS (
		              SELECT 1
		              FROM survey_assignments a2
		              JOIN survey_submissions s2 ON s2.assignment_id = a2.id
		              WHERE a2.campaign_id = a.campaign_id
		                AND a2.assignee_id = a.assignee_id
		                AND a2.id <> a.id
		                AND s2.status IN ('submitted', 'approved', 'rejected')
		            )),
		       COALESCE((
		         SELECT array_agg(x ORDER BY x)
		         FROM (
		           SELECT DISTINCT COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知') AS x
		           FROM survey_assignments a
		           LEFT JOIN users u ON u.id = a.assignee_id
		           WHERE a.campaign_id = c.id
		         ) s
		       ), '{}'::text[])
		FROM survey_campaigns c
		LEFT JOIN survey_templates t ON t.id = c.template_id
		WHERE c.id=$1`, id)
	return scanCampaign(row)
}

func scanCampaign(row pgx.Row) (*SurveyCampaign, error) {
	var c SurveyCampaign
	var defaultsRaw, lockedRaw []byte
	err := row.Scan(
		&c.Id, &c.TemplateId, &c.Title, &c.Description, &c.DueAt, &c.Status, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
		&defaultsRaw, &lockedRaw, &c.DistributionMode,
		&c.TemplateCode, &c.TemplateTitle, &c.AssignmentCount,
		&c.ApprovedCount, &c.PendingReviewCount, &c.RejectedCount, &c.OpenSlotCount, &c.AssigneeNames,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	c.Defaults, err = decodeStringMap(defaultsRaw)
	if err != nil {
		return nil, err
	}
	c.LockedKeys, err = decodeStringSlice(lockedRaw)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func decodeStringSlice(raw []byte) ([]string, error) {
	out := []string{}
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func (m *surveyModel) ListAssignmentsByCampaign(ctx context.Context, campaignID int64) ([]SurveyAssignment, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(s.id, 0), COALESCE(s.status, ''), COALESCE(s.answers, '{}'::jsonb)
		FROM survey_assignments a
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE a.campaign_id=$1
		ORDER BY a.id`, campaignID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]SurveyAssignment, 0)
	for rows.Next() {
		var a SurveyAssignment
		var subID int64
		var subStatus string
		var answersRaw []byte
		if err := rows.Scan(
			&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
			&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName, &subID, &subStatus, &answersRaw,
		); err != nil {
			return nil, err
		}
		if strings.TrimSpace(a.HospitalName) == "" && len(answersRaw) > 0 {
			if ans, err := decodeAnswers(answersRaw); err == nil {
				a.HospitalName = extractHospitalNameFromAnswerMap(ans)
			}
		}
		if subID > 0 {
			a.SubmissionId = &subID
			a.SubmissionStatus = subStatus
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (m *surveyModel) CloseCampaign(ctx context.Context, id int64) error {
	ct, err := m.conn.Exec(ctx, `UPDATE survey_campaigns SET status='closed' WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

// DeleteCampaign hard-deletes a campaign; assignments/submissions cascade via FK.
func (m *surveyModel) DeleteCampaign(ctx context.Context, id int64) error {
	ct, err := m.conn.Exec(ctx, `DELETE FROM survey_campaigns WHERE id=$1`, id)
	if err != nil {
		return err
	}
	if ct.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (m *surveyModel) ListAssignments(ctx context.Context, f SurveyAssignmentFilter) ([]SurveyAssignment, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.AssigneeId > 0 {
		args = append(args, f.AssigneeId)
		where = append(where, fmt.Sprintf("a.assignee_id=$%d", len(args)))
	}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("a.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_assignments a WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(`
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(c.title,''), COALESCE(c.status,''), c.due_at,
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(t.id,0), COALESCE(t.code,''), COALESCE(t.title,''), COALESCE(t.schema, '{}'::jsonb),
		       s.id, COALESCE(s.status,''), COALESCE(s.answers, '{}'::jsonb)
		FROM survey_assignments a
		JOIN survey_campaigns c ON c.id = a.campaign_id
		JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE %s
		ORDER BY a.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveyAssignment, 0)
	for rows.Next() {
		var a SurveyAssignment
		var schema []byte
		var subID *int64
		var answersRaw []byte
		if err := rows.Scan(
			&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
			&a.CampaignTitle, &a.CampaignStatus, &a.DueAt,
			&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName,
			&a.TemplateId, &a.TemplateCode, &a.TemplateTitle, &schema,
			&subID, &a.SubmissionStatus, &answersRaw,
		); err != nil {
			return nil, 0, err
		}
		a.Schema = json.RawMessage(schema)
		a.SubmissionId = subID
		if strings.TrimSpace(a.HospitalName) == "" && len(answersRaw) > 0 {
			if ans, err := decodeAnswers(answersRaw); err == nil {
				a.HospitalName = extractHospitalNameFromAnswerMap(ans)
			}
		}
		items = append(items, a)
	}
	return items, total, rows.Err()
}

func (m *surveyModel) FindAssignmentById(ctx context.Context, id int64) (*SurveyAssignment, error) {
	var a SurveyAssignment
	var schema []byte
	var subID *int64
	var defaultsRaw, lockedRaw []byte
	err := m.conn.QueryRow(ctx, `
		SELECT a.id, a.campaign_id, a.assignee_id, a.hospital_id, a.status, a.created_at, a.updated_at,
		       COALESCE(c.title,''), COALESCE(c.status,''), c.due_at,
		       COALESCE(c.defaults, '{}'::jsonb), COALESCE(c.locked_keys, '[]'::jsonb),
		       COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(h.name,''),
		       COALESCE(t.id,0), COALESCE(t.code,''), COALESCE(t.title,''), COALESCE(t.schema, '{}'::jsonb),
		       s.id, COALESCE(s.status,'')
		FROM survey_assignments a
		JOIN survey_campaigns c ON c.id = a.campaign_id
		JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN hospitals h ON h.id = a.hospital_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		WHERE a.id=$1`, id).Scan(
		&a.Id, &a.CampaignId, &a.AssigneeId, &a.HospitalId, &a.Status, &a.CreatedAt, &a.UpdatedAt,
		&a.CampaignTitle, &a.CampaignStatus, &a.DueAt,
		&defaultsRaw, &lockedRaw,
		&a.AssigneeName, &a.AssigneeEmail, &a.HospitalName,
		&a.TemplateId, &a.TemplateCode, &a.TemplateTitle, &schema,
		&subID, &a.SubmissionStatus,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	a.Schema = json.RawMessage(schema)
	a.SubmissionId = subID
	a.CampaignDefaults, err = decodeStringMap(defaultsRaw)
	if err != nil {
		return nil, err
	}
	a.LockedKeys, err = decodeStringSlice(lockedRaw)
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (m *surveyModel) UpdateAssignmentStatus(ctx context.Context, id int64, status string) error {
	_, err := m.conn.Exec(ctx, `UPDATE survey_assignments SET status=$1 WHERE id=$2`, status, id)
	return err
}

func decodeStringMap(raw []byte) (map[string]string, error) {
	out := map[string]string{}
	if len(raw) == 0 {
		return out, nil
	}
	generic := map[string]any{}
	if err := json.Unmarshal(raw, &generic); err != nil {
		return nil, err
	}
	for k, v := range generic {
		out[k] = anyToTrimmedString(v)
	}
	return out, nil
}

func decodeAnswers(raw []byte) (map[string]any, error) {
	out := map[string]any{}
	if len(raw) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func anyToTrimmedString(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case float64:
		return strings.TrimSpace(fmt.Sprintf("%v", t))
	case bool:
		if t {
			return "true"
		}
		return "false"
	default:
		s := strings.TrimSpace(fmt.Sprint(t))
		if s == "<nil>" {
			return ""
		}
		return s
	}
}

func (m *surveyModel) FindSubmissionByAssignment(ctx context.Context, assignmentID int64) (*SurveySubmission, error) {
	return m.scanSubmission(m.conn.QueryRow(ctx, `
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE s.assignment_id=$1`, assignmentID))
}

func (m *surveyModel) FindSubmissionById(ctx context.Context, id int64) (*SurveySubmission, error) {
	return m.scanSubmission(m.conn.QueryRow(ctx, `
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE s.id=$1`, id))
}

func (m *surveyModel) scanSubmission(row pgx.Row) (*SurveySubmission, error) {
	var s SurveySubmission
	var answersRaw []byte
	err := row.Scan(
		&s.Id, &s.AssignmentId, &s.HospitalId, &answersRaw, &s.Status, &s.CollectedBy, &s.SubmittedAt,
		&s.ReviewedBy, &s.ReviewedAt, &s.ReviewNote, &s.CreatedAt, &s.UpdatedAt,
		&s.CampaignTitle, &s.AssigneeName, &s.AssigneeEmail, &s.CollectorName, &s.HospitalName,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	answers, err := decodeAnswers(answersRaw)
	if err != nil {
		return nil, err
	}
	s.Answers = answers
	if strings.TrimSpace(s.HospitalName) == "" {
		s.HospitalName = extractHospitalNameFromAnswerMap(answers)
	}
	return &s, nil
}

func extractHospitalNameFromAnswerMap(answers map[string]any) string {
	if len(answers) == 0 {
		return ""
	}
	for _, k := range []string{"name", "hospitalName", "hospital_name", "customerName", "customer_name"} {
		if v, ok := answers[k]; ok {
			if s := anyToTrimmedString(v); s != "" {
				return s
			}
		}
	}
	return ""
}

func (m *surveyModel) UpsertDraft(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error) {
	if hospitalID != nil && *hospitalID <= 0 {
		hospitalID = nil
	}
	raw, err := json.Marshal(answers)
	if err != nil {
		return nil, err
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
		VALUES ($1,$2,$3::jsonb,'draft',$4)
		ON CONFLICT (assignment_id) DO UPDATE SET
			hospital_id = EXCLUDED.hospital_id,
			answers = EXCLUDED.answers,
			status = CASE
				WHEN survey_submissions.status IN ('submitted','approved') THEN survey_submissions.status
				ELSE 'draft'
			END,
			collected_by = EXCLUDED.collected_by,
			updated_at = NOW()
		WHERE survey_submissions.status IN ('draft','rejected')
		RETURNING id`, assignmentID, hospitalID, raw, collectorID).Scan(&id)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, fmt.Errorf("submission locked")
		}
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE survey_assignments SET status='in_progress'
		WHERE id=$1 AND status IN ('todo','in_progress')`, assignmentID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return m.FindSubmissionById(ctx, id)
}

func (m *surveyModel) Submit(ctx context.Context, assignmentID, collectorID int64, answers map[string]any, hospitalID *int64) (*SurveySubmission, error) {
	if hospitalID != nil && *hospitalID <= 0 {
		hospitalID = nil
	}
	raw, err := json.Marshal(answers)
	if err != nil {
		return nil, err
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var id int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by, submitted_at)
		VALUES ($1,$2,$3::jsonb,'submitted',$4,NOW())
		ON CONFLICT (assignment_id) DO UPDATE SET
			hospital_id = EXCLUDED.hospital_id,
			answers = EXCLUDED.answers,
			status = 'submitted',
			collected_by = EXCLUDED.collected_by,
			submitted_at = NOW(),
			reviewed_by = NULL,
			reviewed_at = NULL,
			review_note = '',
			updated_at = NOW()
		WHERE survey_submissions.status IN ('draft','rejected','submitted')
		RETURNING id`, assignmentID, hospitalID, raw, collectorID).Scan(&id)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, fmt.Errorf("submission locked")
		}
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE survey_assignments SET status='submitted' WHERE id=$1`, assignmentID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return m.FindSubmissionById(ctx, id)
}

func (m *surveyModel) ListSubmissions(ctx context.Context, f SurveySubmissionFilter) ([]SurveySubmission, int64, error) {
	limit, offset := pageBounds(f.Limit, f.Offset)
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		args = append(args, f.Status)
		where = append(where, fmt.Sprintf("s.status=$%d", len(args)))
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_submissions s WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, limit, offset)
	rows, err := m.conn.Query(ctx, fmt.Sprintf(`
		SELECT s.id, s.assignment_id, s.hospital_id, s.answers, s.status, s.collected_by, s.submitted_at,
		       s.reviewed_by, s.reviewed_at, s.review_note, s.created_at, s.updated_at,
		       COALESCE(c.title,''), COALESCE(u.name,''), COALESCE(u.email,''), COALESCE(cu.name,''),
		       COALESCE(t.schema, '{}'::jsonb), COALESCE(h.name,'')
		FROM survey_submissions s
		JOIN survey_assignments a ON a.id = s.assignment_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN users u ON u.id = a.assignee_id
		LEFT JOIN users cu ON cu.id = s.collected_by
		LEFT JOIN hospitals h ON h.id = COALESCE(s.hospital_id, a.hospital_id)
		WHERE %s
		ORDER BY s.submitted_at DESC NULLS LAST, s.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SurveySubmission, 0)
	for rows.Next() {
		var s SurveySubmission
		var answersRaw []byte
		var schemaRaw []byte
		if err := rows.Scan(
			&s.Id, &s.AssignmentId, &s.HospitalId, &answersRaw, &s.Status, &s.CollectedBy, &s.SubmittedAt,
			&s.ReviewedBy, &s.ReviewedAt, &s.ReviewNote, &s.CreatedAt, &s.UpdatedAt,
			&s.CampaignTitle, &s.AssigneeName, &s.AssigneeEmail, &s.CollectorName, &schemaRaw, &s.HospitalName,
		); err != nil {
			return nil, 0, err
		}
		answers, err := decodeAnswers(answersRaw)
		if err != nil {
			return nil, 0, err
		}
		s.Answers = answers
		s.Schema = json.RawMessage(schemaRaw)
		if strings.TrimSpace(s.HospitalName) == "" {
			s.HospitalName = extractHospitalNameFromAnswerMap(answers)
		}
		items = append(items, s)
	}
	return items, total, rows.Err()
}

func (m *surveyModel) ReviewSubmission(ctx context.Context, id, reviewerID int64, status, note string) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var assignmentID int64
	err = tx.QueryRow(ctx, `
		UPDATE survey_submissions
		SET status=$1, reviewed_by=$2, reviewed_at=NOW(), review_note=$3, updated_at=NOW()
		WHERE id=$4 AND status='submitted'
		RETURNING assignment_id`, status, reviewerID, note, id).Scan(&assignmentID)
	if err != nil {
		return err
	}

	if status == "rejected" {
		// Keep submission + assignment as rejected so collector UI shows「驳回」.
		// Draft/save and resubmit still accept status='rejected' (see UpsertDraft/Submit).
		if _, err := tx.Exec(ctx, `
			UPDATE survey_assignments SET status='rejected' WHERE id=$1`, assignmentID); err != nil {
			return err
		}
	}

	if status == "approved" {
		// Keep survey_submissions (status, reviewed_by/at/note, answers). Never DELETE the
		// assignment here — survey_submissions.assignment_id is ON DELETE CASCADE.
		if _, err := tx.Exec(ctx, `
			UPDATE survey_assignments SET status='approved', updated_at=NOW() WHERE id=$1`, assignmentID); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

// UpdateSubmittedAnswersSQL is the pending-row answers update (keep in sync with UpdateSubmittedAnswers).
// original_answers = COALESCE(original_answers, answers) uses the OLD answers value
// because PostgreSQL evaluates SET expressions against the pre-update row.
const UpdateSubmittedAnswersSQL = `
		UPDATE survey_submissions
		SET answers = $2::jsonb,
		    original_answers = COALESCE(original_answers, answers),
		    updated_at = NOW()
		WHERE id = $1 AND status = 'submitted'`

func (m *surveyModel) UpdateSubmittedAnswers(ctx context.Context, id int64, answers map[string]any) error {
	raw, err := json.Marshal(answers)
	if err != nil {
		return err
	}
	tag, err := m.conn.Exec(ctx, UpdateSubmittedAnswersSQL, id, raw)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func (m *surveyModel) SetSubmissionHospital(ctx context.Context, submissionID, hospitalID int64) error {
	_, err := m.conn.Exec(ctx, `
		UPDATE survey_submissions SET hospital_id=$1, updated_at=NOW() WHERE id=$2`, hospitalID, submissionID)
	return err
}


func (m *surveyModel) SetApprovalSnapshot(ctx context.Context, id int64, snapshot json.RawMessage) error {
	if len(snapshot) == 0 {
		snapshot = json.RawMessage("null")
	}
	_, err := m.conn.Exec(ctx, `
		UPDATE survey_submissions SET approval_snapshot=$2::jsonb, updated_at=NOW() WHERE id=$1`, id, snapshot)
	return err
}

func (m *surveyModel) FindApprovalSnapshot(ctx context.Context, id int64) (json.RawMessage, error) {
	var raw []byte
	err := m.conn.QueryRow(ctx, `SELECT approval_snapshot FROM survey_submissions WHERE id=$1`, id).Scan(&raw)
	if err != nil {
		if err == pgx.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	return json.RawMessage(raw), nil
}

// UnapproveSubmissionSQL is the approved → submitted reopen (keep in sync with UnapproveSubmission).
const UnapproveSubmissionSQL = `
		UPDATE survey_submissions
		SET status = 'submitted',
		    answers = COALESCE(original_answers, answers),
		    original_answers = NULL,
		    approval_snapshot = NULL,
		    reviewed_by = NULL,
		    reviewed_at = NULL,
		    review_note = '',
		    hospital_id = $2,
		    updated_at = NOW()
		WHERE id = $1 AND status = 'approved'`

const UnapproveAssignmentSQL = `
		UPDATE survey_assignments SET status='submitted', updated_at=NOW() WHERE id=$1`

func (m *surveyModel) UnapproveSubmission(ctx context.Context, id int64, hospitalID *int64) error {
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var assignmentID int64
	err = tx.QueryRow(ctx, UnapproveSubmissionSQL+`
		RETURNING assignment_id`, id, hospitalID).Scan(&assignmentID)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, UnapproveAssignmentSQL, assignmentID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (m *surveyModel) CountLaterApprovedOnHospital(ctx context.Context, hospitalID, excludeID int64, after *time.Time) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `
		SELECT COUNT(*) FROM survey_submissions
		WHERE hospital_id=$1 AND id<>$2 AND status='approved'
		  AND ($3::timestamptz IS NULL OR reviewed_at > $3)`,
		hospitalID, excludeID, after).Scan(&n)
	return n, err
}

func (m *surveyModel) CountSubmissionsByHospital(ctx context.Context, hospitalID, excludeID int64) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `
		SELECT COUNT(*) FROM survey_submissions WHERE hospital_id=$1 AND id<>$2`,
		hospitalID, excludeID).Scan(&n)
	return n, err
}

func (m *surveyModel) CountAssignmentsByHospital(ctx context.Context, hospitalID int64) (int64, error) {
	if hospitalID <= 0 {
		return 0, nil
	}
	var n int64
	err := m.conn.QueryRow(ctx, `SELECT COUNT(*) FROM survey_assignments WHERE hospital_id=$1`, hospitalID).Scan(&n)
	return n, err
}

func (m *surveyModel) CreateOpenAssignment(ctx context.Context, campaignID, assigneeID int64) (int64, error) {
	if campaignID <= 0 || assigneeID <= 0 {
		return 0, fmt.Errorf("invalid open assignment args")
	}
	tx, err := m.conn.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	var assignmentID int64
	err = tx.QueryRow(ctx, `
		INSERT INTO survey_assignments (campaign_id, assignee_id, hospital_id, status)
		VALUES ($1,$2,NULL,'todo')
		RETURNING id`, campaignID, assigneeID).Scan(&assignmentID)
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO survey_submissions (assignment_id, hospital_id, answers, status, collected_by)
		VALUES ($1, NULL, '{}'::jsonb, 'draft', $2)
		ON CONFLICT (assignment_id) DO NOTHING`,
		assignmentID, assigneeID,
	); err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return assignmentID, nil
}

// CollectorProgress is one collector's campaign-collection totals and per-campaign breakdown.
type CollectorProgress struct {
	UserId             int64
	Name               string
	Email              string
	AssignedCount      int
	SubmittedCount     int
	PendingReviewCount int
	ApprovedCount      int
	RejectedCount      int
	InProgressCount    int
	OpenSlotCount      int
	Campaigns          []CollectorProgressCampaign
}

type CollectorProgressCampaign struct {
	CampaignId         int64
	CampaignTitle      string
	CampaignStatus     string
	AssignedCount      int
	SubmittedCount     int
	PendingReviewCount int
	ApprovedCount      int
	RejectedCount      int
	InProgressCount    int
	OpenSlotCount      int
}

type collectorProgressRow struct {
	UserID           int64
	Name             string
	Email            string
	CampaignID       int64
	CampaignTitle    string
	CampaignStatus   string
	AssignmentID     int64
	AssignmentStatus string
	HospitalID       *int64
	SubStatus        string
}

type CollectorProgressDetail struct {
	AssignmentId  int64
	UserId        int64
	Name          string
	Email         string
	CampaignId    int64
	CampaignTitle string
	TemplateTitle string
	HospitalName  string
	Progress      string
	SubmittedAt   *time.Time
	ReviewStatus  string
	ReviewedAt    *time.Time
}

type collectorProgressExportRow struct {
	collectorProgressRow
	TemplateTitle string
	HospitalName  string
	SubmittedAt   *time.Time
	ReviewedAt    *time.Time
}

func (m *surveyModel) ListCollectorProgress(ctx context.Context) ([]CollectorProgress, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT u.id,
		       COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'),
		       COALESCE(u.email, ''),
		       c.id, c.title, c.status,
		       a.id, a.status, a.hospital_id,
		       COALESCE(s.status, '')
		FROM survey_assignments a
		JOIN users u ON u.id = a.assignee_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		ORDER BY COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'), c.id, a.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var raw []collectorProgressRow
	for rows.Next() {
		var r collectorProgressRow
		if err := rows.Scan(
			&r.UserID, &r.Name, &r.Email,
			&r.CampaignID, &r.CampaignTitle, &r.CampaignStatus,
			&r.AssignmentID, &r.AssignmentStatus, &r.HospitalID, &r.SubStatus,
		); err != nil {
			return nil, err
		}
		raw = append(raw, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	type key struct {
		UserID     int64
		CampaignID int64
	}
	type bucket struct {
		meta collectorProgressRow
		rows []collectorProgressRow
	}
	groups := map[key]*bucket{}
	order := []key{}
	for _, r := range raw {
		k := key{UserID: r.UserID, CampaignID: r.CampaignID}
		b, ok := groups[k]
		if !ok {
			b = &bucket{meta: r}
			groups[k] = b
			order = append(order, k)
		}
		b.rows = append(b.rows, r)
	}

	isFinished := func(subStatus string) bool {
		return subStatus == "submitted" || subStatus == "approved" || subStatus == "rejected"
	}
	isOpenSlot := func(items []collectorProgressRow, idx int) bool {
		r := items[idx]
		if r.AssignmentStatus != "todo" {
			return false
		}
		if r.HospitalID != nil {
			return false
		}
		if r.SubStatus != "" && r.SubStatus != "draft" {
			return false
		}
		for i, other := range items {
			if i == idx {
				continue
			}
			if isFinished(other.SubStatus) {
				return true
			}
		}
		return false
	}

	outByUser := map[int64]*CollectorProgress{}
	userOrder := []int64{}
	for _, k := range order {
		b := groups[k]
		camp := CollectorProgressCampaign{
			CampaignId:      b.meta.CampaignID,
			CampaignTitle:   b.meta.CampaignTitle,
			CampaignStatus:  b.meta.CampaignStatus,
		}
		for i, r := range b.rows {
			if isOpenSlot(b.rows, i) {
				camp.OpenSlotCount++
				continue
			}
			camp.AssignedCount++
			switch r.SubStatus {
			case "submitted":
				camp.SubmittedCount++
				camp.PendingReviewCount++
			case "approved":
				camp.SubmittedCount++
				camp.ApprovedCount++
			case "rejected":
				camp.SubmittedCount++
				camp.RejectedCount++
			default:
				camp.InProgressCount++
			}
		}
		item, ok := outByUser[k.UserID]
		if !ok {
			item = &CollectorProgress{
				UserId:    b.meta.UserID,
				Name:      b.meta.Name,
				Email:     b.meta.Email,
				Campaigns: []CollectorProgressCampaign{},
			}
			outByUser[k.UserID] = item
			userOrder = append(userOrder, k.UserID)
		}
		item.AssignedCount += camp.AssignedCount
		item.SubmittedCount += camp.SubmittedCount
		item.PendingReviewCount += camp.PendingReviewCount
		item.ApprovedCount += camp.ApprovedCount
		item.RejectedCount += camp.RejectedCount
		item.InProgressCount += camp.InProgressCount
		item.OpenSlotCount += camp.OpenSlotCount
		item.Campaigns = append(item.Campaigns, camp)
	}

	out := make([]CollectorProgress, 0, len(userOrder))
	for _, id := range userOrder {
		out = append(out, *outByUser[id])
	}
	return out, nil
}

func (m *surveyModel) ListCollectorProgressExport(ctx context.Context) ([]CollectorProgress, []CollectorProgressDetail, error) {
	rows, err := m.conn.Query(ctx, `
		SELECT u.id,
		       COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'),
		       COALESCE(u.email, ''),
		       c.id, c.title, c.status,
		       a.id, a.status, a.hospital_id,
		       COALESCE(s.status, ''),
		       COALESCE(t.title, ''),
		       COALESCE(NULLIF(TRIM(h.name), ''), ''),
		       s.submitted_at, s.reviewed_at
		FROM survey_assignments a
		JOIN users u ON u.id = a.assignee_id
		JOIN survey_campaigns c ON c.id = a.campaign_id
		LEFT JOIN survey_templates t ON t.id = c.template_id
		LEFT JOIN survey_submissions s ON s.assignment_id = a.id
		LEFT JOIN hospitals h ON h.id = COALESCE(a.hospital_id, s.hospital_id)
		ORDER BY COALESCE(NULLIF(TRIM(u.name), ''), NULLIF(TRIM(u.email), ''), '未知'), c.id, a.id`)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	var raw []collectorProgressExportRow
	for rows.Next() {
		var r collectorProgressExportRow
		if err := rows.Scan(
			&r.UserID, &r.Name, &r.Email,
			&r.CampaignID, &r.CampaignTitle, &r.CampaignStatus,
			&r.AssignmentID, &r.AssignmentStatus, &r.HospitalID, &r.SubStatus,
			&r.TemplateTitle, &r.HospitalName, &r.SubmittedAt, &r.ReviewedAt,
		); err != nil {
			return nil, nil, err
		}
		raw = append(raw, r)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	type key struct {
		UserID     int64
		CampaignID int64
	}
	type bucket struct {
		meta collectorProgressExportRow
		rows []collectorProgressExportRow
	}
	groups := map[key]*bucket{}
	order := []key{}
	for _, r := range raw {
		k := key{UserID: r.UserID, CampaignID: r.CampaignID}
		b, ok := groups[k]
		if !ok {
			b = &bucket{meta: r}
			groups[k] = b
			order = append(order, k)
		}
		b.rows = append(b.rows, r)
	}

	isFinished := func(subStatus string) bool {
		return subStatus == "submitted" || subStatus == "approved" || subStatus == "rejected"
	}
	isOpenSlot := func(items []collectorProgressExportRow, idx int) bool {
		r := items[idx]
		if r.AssignmentStatus != "todo" {
			return false
		}
		if r.HospitalID != nil {
			return false
		}
		if r.SubStatus != "" && r.SubStatus != "draft" {
			return false
		}
		for i, other := range items {
			if i == idx {
				continue
			}
			if isFinished(other.SubStatus) {
				return true
			}
		}
		return false
	}
	progressOf := func(open bool, subStatus string) (progress, review string) {
		if open {
			return "可继续", "—"
		}
		switch subStatus {
		case "submitted":
			return "待审", "待审核"
		case "approved":
			return "已通过", "已通过"
		case "rejected":
			return "驳回", "已驳回"
		default:
			return "未提交", "—"
		}
	}

	outByUser := map[int64]*CollectorProgress{}
	userOrder := []int64{}
	var details []CollectorProgressDetail
	for _, k := range order {
		b := groups[k]
		camp := CollectorProgressCampaign{
			CampaignId:     b.meta.CampaignID,
			CampaignTitle:  b.meta.CampaignTitle,
			CampaignStatus: b.meta.CampaignStatus,
		}
		for i, r := range b.rows {
			open := isOpenSlot(b.rows, i)
			prog, rev := progressOf(open, r.SubStatus)
			det := CollectorProgressDetail{
				AssignmentId:  r.AssignmentID,
				UserId:        r.UserID,
				Name:          r.Name,
				Email:         r.Email,
				CampaignId:    r.CampaignID,
				CampaignTitle: r.CampaignTitle,
				TemplateTitle: r.TemplateTitle,
				HospitalName:  r.HospitalName,
				Progress:      prog,
				ReviewStatus:  rev,
			}
			if isFinished(r.SubStatus) {
				det.SubmittedAt = r.SubmittedAt
				det.ReviewedAt = r.ReviewedAt
			}
			details = append(details, det)
			if open {
				camp.OpenSlotCount++
				continue
			}
			camp.AssignedCount++
			switch r.SubStatus {
			case "submitted":
				camp.SubmittedCount++
				camp.PendingReviewCount++
			case "approved":
				camp.SubmittedCount++
				camp.ApprovedCount++
			case "rejected":
				camp.SubmittedCount++
				camp.RejectedCount++
			default:
				camp.InProgressCount++
			}
		}
		item, ok := outByUser[k.UserID]
		if !ok {
			item = &CollectorProgress{
				UserId:    b.meta.UserID,
				Name:      b.meta.Name,
				Email:     b.meta.Email,
				Campaigns: []CollectorProgressCampaign{},
			}
			outByUser[k.UserID] = item
			userOrder = append(userOrder, k.UserID)
		}
		item.AssignedCount += camp.AssignedCount
		item.SubmittedCount += camp.SubmittedCount
		item.PendingReviewCount += camp.PendingReviewCount
		item.ApprovedCount += camp.ApprovedCount
		item.RejectedCount += camp.RejectedCount
		item.InProgressCount += camp.InProgressCount
		item.OpenSlotCount += camp.OpenSlotCount
		item.Campaigns = append(item.Campaigns, camp)
	}

	out := make([]CollectorProgress, 0, len(userOrder))
	for _, id := range userOrder {
		out = append(out, *outByUser[id])
	}
	return out, details, nil
}
