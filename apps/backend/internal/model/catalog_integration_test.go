package model

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Run against a fresh disposable database already migrated through 052.
// The fixtures are committed so concurrent connections can observe them.
func TestCatalogProtection(t *testing.T) {
	dsn := os.Getenv("MINDRAY_CATALOG_TEST_DSN")
	if dsn == "" {
		t.Skip("set MINDRAY_CATALOG_TEST_DSN to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	var actor, hospital, device int64
	var line, lineName, category, scope string
	scan := func(dst any, sql string, args ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql, args...).Scan(dst); err != nil {
			t.Fatal(err)
		}
	}
	scan(&actor, `INSERT INTO users(name,email,password,role,status)
 VALUES('Catalog tester','catalog@example.invalid','fixture','admin','approved') RETURNING id`)
	scan(&hospital, `INSERT INTO hospitals(name,province,city,level,type) VALUES('Catalog fixture hospital','','','','') RETURNING id`)
	scan(&device, `INSERT INTO devices(hospital_id,category,model) VALUES($1,'biochem','Catalog device') RETURNING id`, hospital)
	scan(&line, `SELECT code FROM assay_projects WHERE kind='line' AND status='active' ORDER BY code LIMIT 1`)
	scan(&lineName, `SELECT name FROM assay_projects WHERE code=$1`, line)
	scan(&category, `SELECT code FROM assay_projects WHERE kind='category' AND parent_code=$1 ORDER BY code LIMIT 1`, line)
	scan(&scope, `SELECT code FROM field_registry WHERE value_type='group' ORDER BY code LIMIT 1`)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	requireErr := func(got, want error) {
		t.Helper()
		if !errors.Is(got, want) {
			t.Fatalf("got %v, want %v", got, want)
		}
	}

	m := NewMasterDataModel(pool)
	eqa := NewEqaModel(pool)
	assay := func(code, kind, parent string) *AssayProject {
		t.Helper()
		v, err := m.CreateAssayProject(ctx, actor, AssayProjectInput{Code: code, Name: code, Kind: kind, ParentCode: parent})
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	subject := func(code string) {
		t.Helper()
		_, err := eqa.CreateField(ctx, actor, FieldRegistryInput{Code: code, Name: code, ValueType: "boolean", ParentCode: scope})
		if err != nil {
			t.Fatal(err)
		}
	}

	t.Run("legacy and hierarchy are protected", func(t *testing.T) {
		requireErr(m.ChangeCatalog(ctx, actor, "assay", line, "delete", lineName), ErrCatalogProtected)
		requireErr(m.ChangeCatalog(ctx, actor, "assay", line, "disable", lineName), ErrCatalogChildren)
		parent := assay("qa.catalog.empty", "category", line)
		if err := m.ChangeCatalog(ctx, actor, "assay", parent.Code, "disable", parent.Name); err != nil {
			t.Fatal(err)
		}
		_, err := m.CreateAssayProject(ctx, actor, AssayProjectInput{Code: "qa.catalog.orphan", Name: "Orphan", Kind: "item", ParentCode: parent.Code})
		if err == nil {
			t.Fatal("created a child under an inactive parent")
		}
		if _, err := pool.Exec(ctx, `UPDATE assay_projects SET status='active' WHERE id=$1`, parent.Id); err == nil {
			t.Fatal("restored without an administrator")
		}
	})
	t.Run("delete requires exact name and retires code", func(t *testing.T) {
		item := assay("qa.catalog.delete", "item", category)
		requireErr(m.ChangeCatalog(ctx, actor, "assay", item.Code, "delete", item.Name+" "), ErrCatalogConfirmation)
		if _, err := pool.Exec(ctx, `DELETE FROM assay_projects WHERE id=$1`, item.Id); err == nil {
			t.Fatal("deleted without confirmation")
		}
		if err := m.ChangeCatalog(ctx, actor, "assay", item.Code, "delete", item.Name); err != nil {
			t.Fatal(err)
		}
		if got, err := m.GetAssayProjectByCode(ctx, item.Code); err != nil || got != nil {
			t.Fatalf("deleted row retained: %+v %v", got, err)
		}
		if _, err := m.CatalogImpact(ctx, "assay", item.Code); !errors.Is(err, pgx.ErrNoRows) {
			t.Fatalf("deleted item still visible: %v", err)
		}
		_, err := m.CreateAssayProject(ctx, actor, AssayProjectInput{Code: item.Code, Name: item.Name, Kind: item.Kind, ParentCode: category})
		if err == nil {
			t.Fatal("reused a deleted code")
		}
		if _, err := pool.Exec(ctx, `UPDATE devices SET assay_line_code=$1 WHERE id=$2`, item.Code, device); err == nil {
			t.Fatal("accepted a late reference")
		}
	})
	t.Run("inactive used item retains device and hospital data", func(t *testing.T) {
		item := assay("qa.catalog.linked", "item", category)
		dm := NewDeviceModel(pool)
		if err := dm.ReplaceDeviceAssayItems(ctx, device, []string{item.Code}); err != nil {
			t.Fatal(err)
		}
		if err := m.ChangeCatalog(ctx, actor, "assay", item.Code, "disable", item.Name); err != nil {
			t.Fatal(err)
		}
		p, err := m.UpdateAssayProject(ctx, actor, item.Id, AssayProjectInput{Name: "Renamed", SortOrder: 2})
		if err != nil || p.Status != "inactive" {
			t.Fatalf("edit of inactive item: %+v %v", p, err)
		}
		_, err = m.UpdateAssayProject(ctx, actor, item.Id, AssayProjectInput{Name: "Renamed", Status: "active"})
		requireErr(err, ErrCatalogImmutable)
		if err := dm.ReplaceDeviceAssayItems(ctx, device, []string{item.Code}); err != nil {
			t.Fatal(err)
		}
		if err := m.ReplaceHospitalAssaysByCodes(ctx, hospital, []string{item.Code}, "own"); err != nil {
			t.Fatal(err)
		}
		groups, err := m.ListHospitalAssayGroups(ctx, hospital)
		if err != nil || len(groups) != 1 || len(groups[0].Items) != 1 || groups[0].Items[0].Code != item.Code {
			t.Fatalf("historical item absent: %+v %v", groups, err)
		}
		impact, err := m.CatalogImpact(ctx, "assay", item.Code)
		if err != nil || impact.CanDelete() || impact.Devices != 1 || impact.Hospitals != 1 {
			t.Fatalf("bad impact: %+v %v", impact, err)
		}
		if err := m.ChangeCatalog(ctx, actor, "assay", item.Code, "restore", ""); err != nil {
			t.Fatal(err)
		}
		events, err := m.CatalogHistory(ctx, "assay", 0)
		if err != nil || len(events) < 3 {
			t.Fatalf("missing events: %+v %v", events, err)
		}
		if events[0].Action != "restore" || events[0].Actor != "Catalog tester" || events[1].Action != "edit" || events[1].OldName != item.Name || events[1].NewSort != 2 {
			t.Fatalf("bad audit events: %+v", events[:2])
		}
	})
	t.Run("released questionnaire and EQA references still protect", func(t *testing.T) {
		code := "qa.catalog.subject"
		subject(code)
		var template int64
		scan(&template, `INSERT INTO survey_templates(code,title,schema)
     VALUES('qa_catalog_test','Catalog QA',jsonb_build_object($1::text,true)) RETURNING id`, code)
		impact, err := m.CatalogImpact(ctx, "eqa", code)
		if err != nil || impact.CanDelete() || impact.Templates != 1 {
			t.Fatalf("missing template usage: %+v %v", impact, err)
		}
		exec(`DELETE FROM survey_templates WHERE id=$1`, template)
		requireErr(m.ChangeCatalog(ctx, actor, "eqa", code, "delete", code), ErrCatalogProtected)
		if err := m.ChangeCatalog(ctx, actor, "eqa", code, "disable", code); err != nil {
			t.Fatal(err)
		}
		f, err := eqa.GetField(ctx, code)
		if err != nil || f.Status != "inactive" {
			t.Fatalf("inactive subject missing: %+v %v", f, err)
		}
		unused := "qa.catalog.subject_unused"
		subject(unused)
		if err := m.ChangeCatalog(ctx, actor, "eqa", unused, "delete", unused); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("preserve drafts and snapshots but block new inactive selections", func(t *testing.T) {
		code := "qa.catalog.draft"
		subject(code)
		var campaign, assignment, submission int64
		scan(&campaign, `INSERT INTO survey_campaigns(title,template_id) SELECT 'catalog test',min(id) FROM survey_templates RETURNING id`)
		scan(&assignment, `INSERT INTO survey_assignments(campaign_id,assignee_id,hospital_id) VALUES($1,$2,$3) RETURNING id`, campaign, actor, hospital)
		scan(&submission, `INSERT INTO survey_submissions(assignment_id,hospital_id,answers,approval_snapshot) VALUES($1,$2,
     '{"eqa":{"national":{"codes":["qa.catalog.draft"]}}}', '{"eqa":[{"items":[{"fieldCode":"qa.catalog.draft"}]}]}') RETURNING id`, assignment, hospital)
		if err := m.ChangeCatalog(ctx, actor, "eqa", code, "disable", code); err != nil {
			t.Fatal(err)
		}
		exec(`UPDATE survey_submissions SET answers=answers||'{"remark":"qa.catalog.delete"}' WHERE id=$1`, submission)
		i, err := m.CatalogImpact(ctx, "eqa", code)
		if err != nil || i.Submissions != 1 || i.Snapshots != 1 || i.CanDelete() {
			t.Fatalf("incomplete impact: %+v %v", i, err)
		}
		exec(`UPDATE survey_submissions SET answers='{}',approval_snapshot=NULL WHERE id=$1`, submission)
		if _, err := pool.Exec(ctx, `UPDATE survey_submissions SET answers='{"eqa":{"national":{"codes":["qa.catalog.draft"]}}}' WHERE id=$1`, submission); err == nil {
			t.Fatal("new selection of an inactive subject")
		}
		var participation int64
		scan(&participation, `INSERT INTO eqa_participation(hospital_id,year,scope) VALUES($1,2026,'national') RETURNING id`, hospital)
		exec(`INSERT INTO eqa_participation_items(participation_id,field_code) VALUES($1,$2)`, participation, code)
		exec(`UPDATE survey_submissions SET answers='{"eqa":{"national":{"codes":["qa.catalog.draft"]}}}' WHERE id=$1`, submission)
		i, err = m.CatalogImpact(ctx, "eqa", code)
		if err != nil || i.Participations != 1 || i.Hospitals != 1 {
			t.Fatalf("missing participation: %+v %v", i, err)
		}
	})
	t.Run("concurrent first reference wins over deletion", func(t *testing.T) {
		code := "qa.catalog.race"
		subject(code)
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		if _, err := tx.Exec(ctx, `UPDATE hospitals SET archive=jsonb_build_object('codes',jsonb_build_array($1::text)) WHERE id=$2`, code, hospital); err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- m.ChangeCatalog(ctx, actor, "eqa", code, "delete", code) }()
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		requireErr(<-done, ErrCatalogProtected)
	})
}
