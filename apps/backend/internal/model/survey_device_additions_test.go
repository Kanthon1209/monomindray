package model

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Use a disposable database migrated through 053.
func TestSubmissionDeviceAdditions(t *testing.T) {
	dsn := os.Getenv("MINDRAY_SURVEY_TEST_DSN")
	if dsn == "" {
		t.Skip("set MINDRAY_SURVEY_TEST_DSN to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	insert := func(sql string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := pool.QueryRow(ctx, sql+" RETURNING id", args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	user := insert(`INSERT INTO users(name,email,password,role,status)
		VALUES('Tester','additions@example.invalid','fixture','admin','approved')`)
	hospital := insert(`INSERT INTO hospitals(name,province,city,level,type) VALUES('Device log test','','','','')`)
	insert(`INSERT INTO devices(hospital_id,category,model,serial_no) VALUES($1,'biochem','Old','OLD')`, hospital)
	template := insert(`INSERT INTO survey_templates(code,title) VALUES('device-log-test','Test')`)
	campaign := insert(`INSERT INTO survey_campaigns(template_id,title) VALUES($1,'Test')`, template)
	assignment := insert(`INSERT INTO survey_assignments(campaign_id,assignee_id) VALUES($1,$2)`, campaign, user)
	m := NewSurveyModel(pool)
	check := func(want int) {
		t.Helper()
		_, details, err := m.ListCollectorProgressExport(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, d := range details {
			if d.AssignmentId == assignment {
				if d.AddedDeviceCount == nil {
					t.Fatal("missing count")
				}
				if *d.AddedDeviceCount != want {
					t.Fatalf("got %d added devices, want %d", *d.AddedDeviceCount, want)
				}
				return
			}
		}
		t.Fatal("missing assignment")
	}
	answers := map[string]any{
		"devices": []any{map[string]any{"serialNo": "OLD"}, map[string]any{"serialNo": " NEW "}},
		"custom": map[string]any{"devices": []any{
			map[string]any{"serialNo": "NEW"}, map[string]any{"model": "No serial"},
			map[string]any{"model": " "}, map[string]any{"brand": "Only brand"}, nil,
		}},
	}
	sub, err := m.Submit(ctx, assignment, user, answers, &hospital)
	if err != nil {
		t.Fatal(err)
	}
	check(2)
	empty := map[string]any{"devices": []any{map[string]any{"serialNo": "OLD"}}}
	if err := m.UpdateSubmittedAnswers(ctx, sub.Id, empty); err != nil {
		t.Fatal(err)
	}
	check(2)
	if err := m.ReviewSubmission(ctx, sub.Id, user, "rejected", "revise"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.UpsertDraft(ctx, assignment, user, empty, &hospital); err != nil {
		t.Fatal(err)
	}
	check(2)
	if _, err := m.Submit(ctx, assignment, user, empty, &hospital); err != nil {
		t.Fatal(err)
	}
	check(0)
}
