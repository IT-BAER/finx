-- Migration 024: transaction type 'transfer' (money moved between two own accounts).
-- The original CHECK on transactions.type is unnamed; drop it by catalog lookup.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'transactions'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%income%'
  LOOP
    EXECUTE format('ALTER TABLE transactions DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE transactions ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('income', 'expense', 'transfer'));
