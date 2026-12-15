-- +goose Up
ALTER TABLE threads ADD COLUMN cycle_started_at text;
ALTER TABLE task_pulls ADD COLUMN finished_at text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE task_pulls DROP COLUMN finished_at;
ALTER TABLE threads DROP COLUMN cycle_started_at;
