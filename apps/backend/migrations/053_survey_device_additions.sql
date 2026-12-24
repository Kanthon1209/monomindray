-- +goose Up
-- Keep the latest collector submission separate from mutable drafts and reviews.
CREATE TABLE survey_device_additions (
    submission_id BIGINT PRIMARY KEY REFERENCES survey_submissions(id) ON DELETE CASCADE,
    added_count INTEGER NOT NULL CHECK (added_count >= 0)
);

-- Match extractAllDeviceRows and publishDevices: a legacy devices list or a
-- named device block, one insert per new serial, one per valid unserialized row.
-- +goose StatementBegin
CREATE FUNCTION count_survey_device_additions(payload JSONB, hospital BIGINT, submitted TIMESTAMPTZ, snapshot JSONB)
RETURNS INTEGER LANGUAGE SQL STABLE AS $$
    WITH blocks AS (
        SELECT CASE WHEN jsonb_typeof(value) = 'object' AND value ? 'devices'
                    THEN value->'devices' ELSE value END AS items
        FROM jsonb_each(CASE WHEN jsonb_typeof(payload) = 'object' THEN payload ELSE '{}' END)
        WHERE key = 'devices' OR (jsonb_typeof(value) = 'object' AND value ? 'devices')
    ), candidates AS (
        SELECT NULLIF(btrim(item->>'serialNo'), '') AS serial
        FROM blocks CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(items) = 'array' THEN items
                 WHEN jsonb_typeof(items) = 'object' AND items ? 'model' THEN jsonb_build_array(items)
                 ELSE '[]' END
        ) AS item
        WHERE COALESCE(NULLIF(btrim(item->>'model'), ''), NULLIF(btrim(item->>'serialNo'), ''),
                       NULLIF(btrim(item->>'assayLineCode'), '')) IS NOT NULL
    ), existing AS (
        SELECT d.serial_no AS serial FROM devices d
        WHERE d.hospital_id = hospital AND d.created_at <= submitted
          AND (snapshot->>'version') IS NULL
        UNION ALL
        SELECT device->>'serialNo'
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(snapshot->'devices') = 'array'
                                     THEN snapshot->'devices' ELSE '[]' END) AS device
    )
    SELECT (count(DISTINCT serial) + count(*) FILTER (WHERE serial IS NULL))::integer
    FROM candidates c WHERE NOT EXISTS (SELECT FROM existing e WHERE e.serial = c.serial)
$$;
-- +goose StatementEnd

-- Only collector submissions set submitted_at. Approval, reopening, and draft
-- saves must not change attribution. An upsert replaces the previous count.
-- +goose StatementBegin
CREATE FUNCTION record_survey_device_additions() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO survey_device_additions (submission_id, added_count)
    VALUES (NEW.id, count_survey_device_additions(NEW.answers, NEW.hospital_id, NEW.submitted_at, NULL))
    ON CONFLICT (submission_id) DO UPDATE SET added_count = EXCLUDED.added_count;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER survey_device_additions_on_submit
AFTER INSERT OR UPDATE OF submitted_at ON survey_submissions
FOR EACH ROW WHEN (NEW.status = 'submitted' AND NEW.submitted_at IS NOT NULL)
EXECUTE FUNCTION record_survey_device_additions();

-- Prefer the original collector answers and pre-approval inventory. For older
-- records without a snapshot, approximate inventory by device creation time.
-- A saved draft after rejection may have overwritten the last submitted answers.
INSERT INTO survey_device_additions (submission_id, added_count)
SELECT s.id, count_survey_device_additions(COALESCE(s.original_answers, s.answers),
        COALESCE(a.hospital_id, s.hospital_id), s.submitted_at, s.approval_snapshot)
FROM survey_submissions s JOIN survey_assignments a ON a.id = s.assignment_id
WHERE s.submitted_at IS NOT NULL AND s.status <> 'draft';

-- +goose Down
DROP TRIGGER survey_device_additions_on_submit ON survey_submissions;
DROP FUNCTION record_survey_device_additions();
DROP FUNCTION count_survey_device_additions(JSONB, BIGINT, TIMESTAMPTZ, JSONB);
DROP TABLE survey_device_additions;
