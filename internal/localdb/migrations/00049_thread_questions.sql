-- +goose Up
-- Questions an agent asked without stopping (ask_user_async). Unlike
-- thread_requests they outlive the turn and the harness process.
CREATE TABLE thread_questions (
    id text PRIMARY KEY,
    thread_id text NOT NULL,
    message_id text NOT NULL,
    source text NOT NULL,
    source_item_id text NOT NULL DEFAULT '',
    provider text NOT NULL DEFAULT '',
    session_id text NOT NULL DEFAULT '',
    run_id text NOT NULL DEFAULT '',
    provider_turn_id text NOT NULL DEFAULT '',
    questions text NOT NULL,
    answers text NOT NULL DEFAULT '[]',
    state text NOT NULL,
    delivery_id text NOT NULL DEFAULT '',
    queued_run_id text NOT NULL DEFAULT '',
    error_code text NOT NULL DEFAULT '',
    created_at text NOT NULL,
    updated_at text NOT NULL
);
CREATE INDEX thread_questions_state ON thread_questions(thread_id, state);
CREATE UNIQUE INDEX thread_questions_source ON thread_questions(thread_id, source, source_item_id) WHERE source_item_id <> '';
ALTER TABLE thread_queue ADD COLUMN question_id text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE thread_queue DROP COLUMN question_id;
DROP TABLE thread_questions;
