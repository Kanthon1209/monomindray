-- +goose Up
ALTER TABLE field_registry ADD COLUMN status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','inactive'));
ALTER TABLE field_registry DROP CONSTRAINT field_registry_parent_code_fkey,
    ADD CONSTRAINT field_registry_parent_code_fkey FOREIGN KEY(parent_code) REFERENCES field_registry(code) ON DELETE RESTRICT;
ALTER TABLE assay_projects DROP CONSTRAINT fk_assay_projects_parent,
    ADD CONSTRAINT fk_assay_projects_parent FOREIGN KEY(parent_code) REFERENCES assay_projects(code) ON DELETE RESTRICT;
ALTER TABLE hospital_assays DROP CONSTRAINT hospital_assays_assay_project_id_fkey,
    ADD CONSTRAINT hospital_assays_assay_project_id_fkey FOREIGN KEY(assay_project_id) REFERENCES assay_projects(id) ON DELETE RESTRICT;
ALTER TABLE device_assay_items DROP CONSTRAINT device_assay_items_assay_project_id_fkey,
    ADD CONSTRAINT device_assay_items_assay_project_id_fkey FOREIGN KEY(assay_project_id) REFERENCES assay_projects(id) ON DELETE RESTRICT;

-- Pre-migration history cannot be reconstructed from current associations.
CREATE TABLE catalog_guard (
    domain text NOT NULL,
    code text NOT NULL,
    reason text NOT NULL CHECK (reason IN ('legacy','used','unused','deleted')),
    PRIMARY KEY(domain,code)
);
INSERT INTO catalog_guard SELECT 'assay',code,'legacy' FROM assay_projects WHERE code IS NOT NULL;
INSERT INTO catalog_guard SELECT 'eqa',code,'legacy' FROM field_registry;
CREATE INDEX catalog_unused ON catalog_guard(domain,code) WHERE reason IN ('unused','deleted');

CREATE TABLE catalog_events (
    id bigserial PRIMARY KEY,
    domain text NOT NULL,
    code text NOT NULL,
    action text NOT NULL,
    actor_id bigint,
    actor_name text NOT NULL,
    old_name text, new_name text,
    old_sort integer, new_sort integer,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX catalog_events_recent ON catalog_events(domain,id DESC);

-- Compare complete JSON strings, including legacy object keys. Prefer an extra
-- protection over missing a reference in a user-defined block or snapshot.
-- +goose StatementBegin
CREATE FUNCTION catalog_mentions(doc jsonb, key_code text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT strpos(doc::text, to_jsonb(key_code)::text) > 0
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION catalog_usage(d text, k text)
RETURNS TABLE(children bigint, hospitals bigint, devices bigint, participations bigint,
              submissions bigint, snapshots bigint, templates bigint, campaigns bigint,
              archives bigint, changes bigint) LANGUAGE sql STABLE AS $$
    WITH project AS (SELECT id FROM assay_projects WHERE d='assay' AND code=k)
    SELECT
        CASE WHEN d='assay' THEN (SELECT count(*) FROM assay_projects WHERE parent_code=k)
             ELSE (SELECT count(*) FROM field_registry WHERE parent_code=k) END,
        CASE WHEN d='assay' THEN (SELECT count(DISTINCT hospital_id) FROM hospital_assays WHERE assay_project_id IN (SELECT id FROM project))
             ELSE (SELECT count(DISTINCT p.hospital_id) FROM eqa_participation_items i JOIN eqa_participation p ON p.id=i.participation_id WHERE i.field_code=k) END,
        (SELECT count(*) FROM devices WHERE d='assay' AND (assay_line_code=k OR id IN
            (SELECT device_id FROM device_assay_items WHERE assay_project_id IN (SELECT id FROM project)))),
        (SELECT count(*) FROM eqa_participation_items WHERE d='eqa' AND field_code=k),
        (SELECT count(*) FROM survey_submissions WHERE catalog_mentions(answers,k) OR catalog_mentions(original_answers,k)),
        (SELECT count(*) FROM survey_submissions WHERE catalog_mentions(approval_snapshot,k)),
        (SELECT count(*) FROM survey_templates WHERE catalog_mentions(schema,k)),
        (SELECT count(*) FROM survey_campaigns WHERE catalog_mentions(defaults,k) OR catalog_mentions(locked_keys,k)),
        (SELECT count(*) FROM hospitals WHERE catalog_mentions(archive,k))
          + (SELECT count(*) FROM hospital_project_items WHERE catalog_mentions(meta,k))
          + (SELECT count(*) FROM hospital_assays WHERE catalog_mentions(meta,k)),
        (SELECT count(*) FROM eqa_change_log WHERE d='eqa' AND catalog_mentions(detail,k))
$$;
-- +goose StatementEnd

-- Reject stale selections only in actual answer fields. Free text coinciding
-- with a retired code must never prevent saving an unrelated questionnaire.
-- +goose StatementBegin
CREATE FUNCTION catalog_selected(doc jsonb, k text, d text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT catalog_mentions(doc,k) AND (
        jsonb_path_exists(doc, '$.**.codes[*] ? (@ == $v)', jsonb_build_object('v',k))
        OR CASE WHEN d='assay' THEN
            jsonb_path_exists(doc, '$.**.itemCodes[*] ? (@ == $v)', jsonb_build_object('v',k))
            OR jsonb_path_exists(doc, '$.**.assayCodes[*] ? (@ == $v)', jsonb_build_object('v',k))
            OR jsonb_path_exists(doc, '$.**.assays[*] ? (@ == $v)', jsonb_build_object('v',k))
            OR jsonb_path_exists(doc, '$.**.assayLineCode ? (@ == $v)', jsonb_build_object('v',k))
            OR jsonb_path_exists(doc, '$.**.lineCode ? (@ == $v)', jsonb_build_object('v',k))
        ELSE
            jsonb_path_exists(doc, '$.**.fieldCode ? (@ == $v)', jsonb_build_object('v',k))
            OR jsonb_path_exists(doc, '$.**.keyvalue() ? (@.key == $v && @.value == true)', jsonb_build_object('v',k), true)
        END)
$$;
-- +goose StatementEnd

-- Keep existing drafts, defaults and hospital prefill valid after retirement.
-- +goose StatementBegin
CREATE FUNCTION catalog_check_submission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    node record;
    h bigint;
    preset jsonb;
BEGIN
    IF TG_OP='UPDATE' AND OLD.answers IS NOT DISTINCT FROM NEW.answers THEN RETURN NEW; END IF;
    FOR node IN
        SELECT 'assay' AS domain,code FROM assay_projects WHERE status='inactive'
        UNION ALL SELECT 'eqa',code FROM field_registry WHERE status='inactive'
    LOOP
        IF NOT coalesce(catalog_selected(NEW.answers,node.code,node.domain),false)
            OR coalesce(catalog_selected(OLD.answers,node.code,node.domain),false)
            OR coalesce(catalog_selected(OLD.original_answers,node.code,node.domain),false) THEN CONTINUE;
        END IF;
        SELECT coalesce(NEW.hospital_id,a.hospital_id), c.defaults INTO h,preset
            FROM survey_assignments a JOIN survey_campaigns c ON c.id=a.campaign_id WHERE a.id=NEW.assignment_id;
        IF catalog_selected(preset,node.code,node.domain) THEN CONTINUE; END IF;
        IF node.domain='assay' THEN
            IF EXISTS(SELECT FROM hospital_assays ha JOIN assay_projects p ON p.id=ha.assay_project_id
                    WHERE ha.hospital_id=h AND p.code=node.code)
                OR EXISTS(SELECT FROM devices v WHERE v.hospital_id=h AND (v.assay_line_code=node.code OR EXISTS(
                    SELECT FROM device_assay_items i JOIN assay_projects p ON p.id=i.assay_project_id
                    WHERE i.device_id=v.id AND p.code=node.code))) THEN CONTINUE; END IF;
        ELSIF EXISTS(SELECT FROM eqa_participation p JOIN eqa_participation_items i ON i.participation_id=p.id
                    WHERE p.hospital_id=h AND i.field_code=node.code) THEN CONTINUE;
        END IF;
        RAISE EXCEPTION 'catalog_inactive_selection';
    END LOOP;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER catalog_check_submission AFTER INSERT OR UPDATE OF answers ON survey_submissions
    FOR EACH ROW EXECUTE FUNCTION catalog_check_submission();

-- Keep a permanent first-use marker, even after a draft or association is removed.
-- +goose StatementBegin
CREATE FUNCTION catalog_mark_used() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    doc jsonb;
    k text;
    d text := 'assay';
BEGIN
    IF TG_TABLE_NAME='eqa_participation_items' THEN
        d := 'eqa';
        k := NEW.field_code;
    ELSIF TG_TABLE_NAME='devices' THEN
        k := NEW.assay_line_code;
    ELSIF TG_TABLE_NAME IN ('hospital_assays','device_assay_items') THEN
        SELECT code INTO k FROM assay_projects WHERE id=NEW.assay_project_id;
        IF TG_TABLE_NAME='hospital_assays' THEN doc := NEW.meta; END IF;
    ELSIF TG_TABLE_NAME='survey_submissions' THEN
        doc := jsonb_build_array(NEW.answers,NEW.original_answers,NEW.approval_snapshot);
    ELSIF TG_TABLE_NAME='survey_templates' THEN doc := NEW.schema;
    ELSIF TG_TABLE_NAME='survey_campaigns' THEN doc := jsonb_build_array(NEW.defaults,NEW.locked_keys);
    ELSIF TG_TABLE_NAME='hospitals' THEN doc := NEW.archive;
    ELSIF TG_TABLE_NAME='hospital_project_items' THEN doc := NEW.meta;
    ELSIF TG_TABLE_NAME='eqa_change_log' THEN doc := NEW.detail;
    END IF;
    -- The same row lock serializes the first use with permanent deletion.
    PERFORM FROM catalog_guard WHERE reason IN ('unused','deleted')
        AND ((domain=d AND code=k) OR catalog_mentions(doc,code))
        ORDER BY domain,code FOR UPDATE;
    IF EXISTS(SELECT FROM catalog_guard WHERE reason='deleted'
        AND ((domain=d AND code=k) OR catalog_selected(doc,code,domain))) THEN
        RAISE EXCEPTION 'catalog_deleted_reference';
    END IF;
    UPDATE catalog_guard SET reason='used' WHERE reason='unused'
        AND ((domain=d AND code=k) OR catalog_mentions(doc,code));
    RETURN NEW;
END $$;
-- +goose StatementEnd

CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF field_code ON eqa_participation_items FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF assay_line_code ON devices FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF assay_project_id, meta ON hospital_assays FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF assay_project_id ON device_assay_items FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF answers,original_answers,approval_snapshot ON survey_submissions FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF schema ON survey_templates FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF defaults,locked_keys ON survey_campaigns FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF archive ON hospitals FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF meta ON hospital_project_items FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();
CREATE TRIGGER catalog_use AFTER INSERT OR UPDATE OF detail ON eqa_change_log FOR EACH ROW EXECUTE FUNCTION catalog_mark_used();

-- +goose StatementBegin
CREATE FUNCTION catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    d text := TG_ARGV[0];
    k text := coalesce(NEW.code,OLD.code);
    actor bigint := nullif(current_setting('mindray.catalog_actor',true),'')::bigint;
    actor_label text;
    operation text;
    parent_status text;
    has_children boolean;
BEGIN
    IF actor IS NOT NULL THEN
        SELECT name INTO actor_label FROM users WHERE id=actor AND role='admin' AND status='approved';
        IF NOT FOUND THEN RAISE EXCEPTION 'catalog_admin_required'; END IF;
    END IF;
    IF TG_OP='INSERT' THEN
        IF NEW.parent_code IS NOT NULL THEN
            EXECUTE format('SELECT status FROM %I WHERE code=$1 FOR UPDATE', TG_TABLE_NAME)
                INTO parent_status USING NEW.parent_code;
            IF parent_status IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'catalog_invalid_parent'; END IF;
            UPDATE catalog_guard SET reason='used' WHERE domain=d AND code=NEW.parent_code AND reason='unused';
        END IF;
        IF NEW.status <> 'active' THEN RAISE EXCEPTION 'catalog_immutable'; END IF;
        INSERT INTO catalog_guard VALUES (d,k,'unused');
        IF EXISTS(SELECT FROM catalog_usage(d,k) WHERE hospitals+devices+participations+submissions+snapshots+templates+campaigns+archives+changes>0) THEN
            UPDATE catalog_guard SET reason='used' WHERE domain=d AND code=k;
        END IF;
        operation := 'create';
    ELSIF TG_OP='DELETE' THEN
        IF actor IS NULL OR current_setting('mindray.catalog_confirmation',true) IS DISTINCT FROM OLD.name THEN
            RAISE EXCEPTION 'catalog_confirmation_required';
        END IF;
        UPDATE catalog_guard SET reason='deleted' WHERE domain=d AND code=k AND reason='unused';
        IF NOT FOUND OR EXISTS(SELECT FROM catalog_usage(d,k) WHERE children+hospitals+devices+participations+submissions+snapshots+templates+campaigns+archives+changes>0) THEN
            RAISE EXCEPTION 'catalog_protected';
        END IF;
        operation := 'delete';
    ELSE
        IF NEW.code IS DISTINCT FROM OLD.code OR NEW.parent_code IS DISTINCT FROM OLD.parent_code
           OR (to_jsonb(NEW)->TG_ARGV[1]) IS DISTINCT FROM (to_jsonb(OLD)->TG_ARGV[1]) THEN
            RAISE EXCEPTION 'catalog_immutable';
        END IF;
        operation := 'edit';
        IF NEW.status IS DISTINCT FROM OLD.status THEN
            IF NEW.status='inactive' THEN
                EXECUTE format('SELECT EXISTS(SELECT FROM %I WHERE parent_code=$1)',TG_TABLE_NAME) INTO has_children USING k;
                IF has_children THEN RAISE EXCEPTION 'catalog_children'; END IF;
                IF actor IS NULL OR current_setting('mindray.catalog_confirmation',true) IS DISTINCT FROM OLD.name THEN
                    RAISE EXCEPTION 'catalog_confirmation_required';
                END IF;
                operation := 'disable';
            ELSE
                IF actor IS NULL THEN RAISE EXCEPTION 'catalog_admin_required'; END IF;
                operation := 'restore';
            END IF;
        ELSIF NEW.name=OLD.name AND NEW.sort_order=OLD.sort_order THEN RETURN NEW;
        END IF;
    END IF;
    INSERT INTO catalog_events(domain,code,action,actor_id,actor_name,old_name,new_name,old_sort,new_sort)
        VALUES(d,k,operation,actor,coalesce(nullif(actor_label,''),'系统'),OLD.name,NEW.name,OLD.sort_order,NEW.sort_order);
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER catalog_change BEFORE INSERT OR UPDATE OR DELETE ON field_registry FOR EACH ROW EXECUTE FUNCTION catalog_change('eqa','value_type');
CREATE TRIGGER catalog_change BEFORE INSERT OR UPDATE OR DELETE ON assay_projects FOR EACH ROW EXECUTE FUNCTION catalog_change('assay','kind');

-- +goose Down
DROP TRIGGER catalog_change ON field_registry;
DROP TRIGGER catalog_change ON assay_projects;
DROP FUNCTION catalog_change();
DROP TRIGGER catalog_use ON eqa_participation_items;
DROP TRIGGER catalog_use ON devices;
DROP TRIGGER catalog_use ON hospital_assays;
DROP TRIGGER catalog_use ON device_assay_items;
DROP TRIGGER catalog_use ON survey_submissions;
DROP TRIGGER catalog_use ON survey_templates;
DROP TRIGGER catalog_use ON survey_campaigns;
DROP TRIGGER catalog_use ON hospitals;
DROP TRIGGER catalog_use ON hospital_project_items;
DROP TRIGGER catalog_use ON eqa_change_log;
DROP TRIGGER catalog_check_submission ON survey_submissions;
DROP FUNCTION catalog_check_submission();
DROP FUNCTION catalog_mark_used();
DROP FUNCTION catalog_selected(jsonb,text,text);
DROP FUNCTION catalog_usage(text,text);
DROP FUNCTION catalog_mentions(jsonb,text);
DROP TABLE catalog_guard, catalog_events;
ALTER TABLE field_registry DROP CONSTRAINT field_registry_parent_code_fkey,
    ADD CONSTRAINT field_registry_parent_code_fkey FOREIGN KEY(parent_code) REFERENCES field_registry(code) ON DELETE SET NULL;
ALTER TABLE assay_projects DROP CONSTRAINT fk_assay_projects_parent,
    ADD CONSTRAINT fk_assay_projects_parent FOREIGN KEY(parent_code) REFERENCES assay_projects(code) ON DELETE CASCADE;
ALTER TABLE hospital_assays DROP CONSTRAINT hospital_assays_assay_project_id_fkey,
    ADD CONSTRAINT hospital_assays_assay_project_id_fkey FOREIGN KEY(assay_project_id) REFERENCES assay_projects(id) ON DELETE SET NULL;
ALTER TABLE device_assay_items DROP CONSTRAINT device_assay_items_assay_project_id_fkey,
    ADD CONSTRAINT device_assay_items_assay_project_id_fkey FOREIGN KEY(assay_project_id) REFERENCES assay_projects(id) ON DELETE CASCADE;
ALTER TABLE field_registry DROP COLUMN status;
