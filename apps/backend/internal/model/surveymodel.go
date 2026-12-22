package model

import (
	"context"
	"encoding/json"
	"time"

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
	Id                 int64
	TemplateId         int64
	Title              string
	Description        string
	DueAt              *time.Time
	Status             string
	CreatedBy          *int64
	CreatedAt          time.Time
	UpdatedAt          time.Time
	Defaults           map[string]string
	LockedKeys         []string
	DistributionMode   string
	TemplateCode       string
	TemplateTitle      string
	AssignmentCount    int
	ApprovedCount      int
	PendingReviewCount int
	RejectedCount      int
	OpenSlotCount      int
	AssigneeNames      []string
	MemberIDs          []int64
}

type SurveyAssignment struct {
	Id                  int64
	CampaignId          int64
	AssigneeId          int64
	HospitalId          *int64
	HospitalName        string
	Status              string
	CreatedAt           time.Time
	UpdatedAt           time.Time
	CampaignTitle       string
	CampaignStatus      string
	DistributionMode    string
	DueAt               *time.Time
	CampaignDefaults    map[string]string
	LockedKeys          []string
	AssigneeName        string
	AssigneeEmail       string
	TemplateId          int64
	TemplateCode        string
	TemplateTitle       string
	Schema              json.RawMessage
	SubmissionId        *int64
	SubmissionUpdatedAt *time.Time
	SubmissionStatus    string
	ListAnswers         map[string]any
}

type SurveySubmission struct {
	Id            int64
	AssignmentId  int64
	HospitalId    *int64
	HospitalName  string
	Answers       map[string]any
	Schema        json.RawMessage
	Status        string
	CollectedBy   *int64
	SubmittedAt   *time.Time
	ReviewedBy    *int64
	ReviewedAt    *time.Time
	ReviewNote    string
	CreatedAt     time.Time
	UpdatedAt     time.Time
	CampaignTitle string
	AssigneeName  string
	AssigneeEmail string
	CollectorName string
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
	UpdateCampaign(ctx context.Context, c *SurveyCampaign, edits CampaignEdits) error
	AddCampaignAssignments(ctx context.Context, c *SurveyCampaign, specs []SurveyAssignmentSpec) error
	ListCampaigns(ctx context.Context, f SurveyCampaignFilter) ([]SurveyCampaign, int64, error)
	FindCampaignById(ctx context.Context, id int64) (*SurveyCampaign, error)
	ListCollectorProgress(ctx context.Context) ([]CollectorProgress, error)
	ListSurveyReviewEvents(ctx context.Context) ([]SurveyReviewEvent, error)
	ListCollectorProgressExport(ctx context.Context) ([]CollectorProgress, []CollectorProgressDetail, error)
	ListAssignmentsByCampaigns(ctx context.Context, campaignIDs []int64) ([]SurveyAssignment, error)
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
	DeleteOpenSubmission(ctx context.Context, id, ownerID int64) error
	LockSubmissionApproval(ctx context.Context, id int64) (func(), error)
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
	UnapproveSubmission(ctx context.Context, id, reviewerID int64, hospitalID *int64) error
	CountLaterApprovedOnHospital(ctx context.Context, hospitalID, excludeID int64, after *time.Time) (int64, error)
	CountSubmissionsByHospital(ctx context.Context, hospitalID, excludeID int64) (int64, error)
	CountAssignmentsByHospital(ctx context.Context, hospitalID int64) (int64, error)
	// CreateOpenAssignment returns the available blank task for multi-fill, creating it if needed.
	CreateOpenAssignment(ctx context.Context, campaignID, assigneeID int64) (int64, error)
}

type surveyModel struct{ conn *pgxpool.Pool }

func NewSurveyModel(conn *pgxpool.Pool) SurveyModel {
	return &surveyModel{conn: conn}
}
