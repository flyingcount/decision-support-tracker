-- 0002: calibration fields on the DecisionRecord, outcome comparison, criterion weights.
-- Additive and idempotent: safe to re-run. Existing rows keep NULLs for the new columns.

-- Item 4: operator-set weight per success criterion (criterion text -> 1..5).
ALTER TABLE council_specifications
  ADD COLUMN IF NOT EXISTS criterion_weights JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Item 3: calibration captured at decision time.
ALTER TABLE decision_records
  ADD COLUMN IF NOT EXISTS expected_outcome TEXT,
  ADD COLUMN IF NOT EXISTS confidence_pct INTEGER,
  ADD COLUMN IF NOT EXISTS pre_mortem TEXT,
  ADD COLUMN IF NOT EXISTS key_assumptions JSONB,
  ADD COLUMN IF NOT EXISTS review_due_at DATE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'decision_records_confidence_pct_range'
  ) THEN
    ALTER TABLE decision_records
      ADD CONSTRAINT decision_records_confidence_pct_range
      CHECK (confidence_pct IS NULL OR confidence_pct BETWEEN 0 AND 100);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS decision_records_review_due_at_idx
  ON decision_records(review_due_at);

-- Item 3: how the outcome compared with the prediction.
ALTER TABLE outcome_reviews
  ADD COLUMN IF NOT EXISTS result_vs_expectation TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'outcome_reviews_result_vs_expectation_check'
  ) THEN
    ALTER TABLE outcome_reviews
      ADD CONSTRAINT outcome_reviews_result_vs_expectation_check
      CHECK (
        result_vs_expectation IS NULL
        OR result_vs_expectation IN ('better', 'as_expected', 'worse')
      );
  END IF;
END
$$;

-- Keep the DecisionRecord immutable, now including the calibration fields.
CREATE OR REPLACE FUNCTION prevent_decision_record_binding_update()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.chosen_options IS DISTINCT FROM OLD.chosen_options
     OR NEW.rationale IS DISTINCT FROM OLD.rationale
     OR NEW.dissent IS DISTINCT FROM OLD.dissent
     OR NEW.decision_id IS DISTINCT FROM OLD.decision_id
     OR NEW.created_by_operator_id IS DISTINCT FROM OLD.created_by_operator_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.expected_outcome IS DISTINCT FROM OLD.expected_outcome
     OR NEW.confidence_pct IS DISTINCT FROM OLD.confidence_pct
     OR NEW.pre_mortem IS DISTINCT FROM OLD.pre_mortem
     OR NEW.key_assumptions IS DISTINCT FROM OLD.key_assumptions
     OR NEW.review_due_at IS DISTINCT FROM OLD.review_due_at THEN
    RAISE EXCEPTION 'decision_records binding fields are immutable'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$fn$;
