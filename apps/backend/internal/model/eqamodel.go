package model

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type FieldRegistry struct {
	Code       string          `db:"code"`
	Name       string          `db:"name"`
	ValueType  string          `db:"value_type"`
	ParentCode *string         `db:"parent_code"`
	EnumValues json.RawMessage `db:"enum_values"`
	SortOrder  int             `db:"sort_order"`
	CreatedAt  time.Time       `db:"created_at"`
	UpdatedAt  time.Time       `db:"updated_at"`
	UsageCount int64           `db:"usage_count"` // eqa_participation_items refs; not a column
}

// FieldRegistryInput is used to create/update field_registry rows (EQA subject tree).
type FieldRegistryInput struct {
	Code       string
	Name       string
	ValueType  string
	ParentCode string
	EnumValues []string
	SortOrder  int
}

type EqaParticipation struct {
	Id           int64     `db:"id"`
	HospitalId   int64     `db:"hospital_id"`
	HospitalName string    `db:"hospital_name"`
	Year         int       `db:"year"`
	Scope        string    `db:"scope"`
	Tags         []string  `db:"tags"`
	OwnerUserId  *int64    `db:"owner_user_id"`
	OwnerName    string    `db:"owner_name"`
	CreatedAt    time.Time `db:"created_at"`
	UpdatedAt    time.Time `db:"updated_at"`
	ItemCount    int64     `db:"item_count"`
}

type EqaParticipationItem struct {
	Id              int64     `db:"id"`
	ParticipationId int64     `db:"participation_id"`
	FieldCode       string    `db:"field_code"`
	FieldName       string    `db:"field_name"`
	Value           bool      `db:"value"`
	CreatedAt       time.Time `db:"created_at"`
	UpdatedAt       time.Time `db:"updated_at"`
}

type EqaDashboardStats struct {
	TotalParticipations int64
	ByScope             []EqaScopeCount
	TopItems            []EqaItemCount
	OwnerProgress       []EqaOwnerProgress
	CoverageHospitals   int64
}

type EqaScopeCount struct {
	Scope string
	Count int64
}

type EqaItemCount struct {
	FieldCode string
	FieldName string
	Count     int64
}

type EqaOwnerProgress struct {
	OwnerUserId   *int64
	OwnerName     string
	Participation int64
	ItemCount     int64
}

type EqaModel interface {
	ListFields(ctx context.Context) ([]FieldRegistry, error)
	GetField(ctx context.Context, code string) (*FieldRegistry, error)
	CreateField(ctx context.Context, in FieldRegistryInput) (*FieldRegistry, error)
	UpdateField(ctx context.Context, code string, in FieldRegistryInput) (*FieldRegistry, error)
	DeleteField(ctx context.Context, code string) error
	ListParticipations(ctx context.Context, year int, scope string, hospitalID, ownerID int64, fieldCode string, limit, offset int) ([]EqaParticipation, int64, error)
	FindParticipation(ctx context.Context, id int64) (*EqaParticipation, error)
	FindParticipationByKey(ctx context.Context, hospitalID int64, year int, scope string) (*EqaParticipation, error)
	CreateParticipation(ctx context.Context, p *EqaParticipation) (*EqaParticipation, error)
	UpdateParticipation(ctx context.Context, p *EqaParticipation) (*EqaParticipation, error)
	DeleteParticipation(ctx context.Context, id int64) error
	ListItems(ctx context.Context, participationID int64) ([]EqaParticipationItem, error)
	ReplaceItems(ctx context.Context, participationID int64, items []EqaParticipationItem) error
	UpsertItem(ctx context.Context, participationID int64, fieldCode string, value bool) error
	AddChangeLog(ctx context.Context, participationID, hospitalID *int64, actorID int64, action string, detail map[string]any) error
	Dashboard(ctx context.Context, year int) (*EqaDashboardStats, error)
}

type eqaModel struct{ conn *pgxpool.Pool }

func NewEqaModel(conn *pgxpool.Pool) EqaModel { return &eqaModel{conn: conn} }
