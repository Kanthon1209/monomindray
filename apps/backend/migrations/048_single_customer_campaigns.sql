-- +goose Up
ALTER TABLE survey_campaigns DROP CONSTRAINT survey_campaigns_distribution_mode_check;
ALTER TABLE survey_campaigns ADD CONSTRAINT survey_campaigns_distribution_mode_check
    CHECK (distribution_mode IN ('hospital', 'collector_open', 'collector_single'));

-- +goose Down
-- Do not silently turn limited assignments into repeatable campaigns.
ALTER TABLE survey_campaigns DROP CONSTRAINT survey_campaigns_distribution_mode_check;
ALTER TABLE survey_campaigns ADD CONSTRAINT survey_campaigns_distribution_mode_check
    CHECK (distribution_mode IN ('hospital', 'collector_open'));
