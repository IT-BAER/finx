-- Migration 026: per-transaction flag; excluded rows leave income/expense totals, keep balances.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS exclude_from_reports BOOLEAN NOT NULL DEFAULT FALSE;
