-- +goose Up
ALTER TABLE users
    ADD COLUMN show_unset_stage_customers boolean NOT NULL DEFAULT false,
    ADD COLUMN show_submission_log boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE users
    DROP COLUMN show_submission_log,
    DROP COLUMN show_unset_stage_customers;
