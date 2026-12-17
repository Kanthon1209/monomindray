-- +goose Up
-- A participant can join a campaign before their first hospital is assigned.
CREATE TABLE survey_campaign_members (
    campaign_id BIGINT NOT NULL REFERENCES survey_campaigns(id) ON DELETE CASCADE,
    assignee_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (campaign_id, assignee_id)
);

INSERT INTO survey_campaign_members (campaign_id, assignee_id)
SELECT DISTINCT campaign_id, assignee_id FROM survey_assignments;

-- +goose Down
DROP TABLE survey_campaign_members;
