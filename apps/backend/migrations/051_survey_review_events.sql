-- +goose Up
CREATE TABLE survey_review_events (
    id BIGSERIAL PRIMARY KEY,
    submission_id BIGINT NOT NULL REFERENCES survey_submissions(id) ON DELETE CASCADE,
    reviewer_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'unapproved')),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX survey_review_events_submission_idx ON survey_review_events (submission_id);

-- Capture decisions in the same transaction, including during a rolling deployment.
-- +goose StatementBegin
CREATE FUNCTION log_survey_review_decision() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO survey_review_events (submission_id, reviewer_id, action, occurred_at, note)
    VALUES (NEW.id, NEW.reviewed_by, NEW.status, NEW.reviewed_at, NEW.review_note);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER survey_review_decision
AFTER UPDATE OF status ON survey_submissions
FOR EACH ROW WHEN (OLD.status = 'submitted' AND NEW.status IN ('approved', 'rejected'))
EXECUTE FUNCTION log_survey_review_decision();

-- Only backfill decisions with an actual review timestamp. Saving a rejected
-- draft may have left the decision on the assignment.
INSERT INTO survey_review_events (submission_id, reviewer_id, action, occurred_at, note)
SELECT s.id, s.reviewed_by, CASE WHEN s.status='approved' THEN 'approved' ELSE 'rejected' END,
       s.reviewed_at, s.review_note
FROM survey_submissions s JOIN survey_assignments a ON a.id=s.assignment_id
WHERE s.reviewed_at IS NOT NULL AND
      (s.status IN ('approved','rejected') OR (s.status='draft' AND a.status='rejected'));

-- +goose Down
DROP TRIGGER survey_review_decision ON survey_submissions;
DROP FUNCTION log_survey_review_decision();
DROP TABLE survey_review_events;
