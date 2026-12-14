import {
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const operators = pgTable("operators", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const decisions = pgTable("decisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  operatorId: uuid("operator_id")
    .notNull()
    .references(() => operators.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  context: text("context").notNull().default(""),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const councilSpecifications = pgTable("council_specifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" })
    .unique(),
  problemFraming: text("problem_framing").notNull().default(""),
  optionsUnderTest: jsonb("options_under_test").notNull().default([]),
  constraints: jsonb("constraints").notNull().default([]),
  successCriteria: jsonb("success_criteria").notNull().default([]),
  criterionWeights: jsonb("criterion_weights").notNull().default({}),
  seatCharges: jsonb("seat_charges").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assumptions = pgTable("assumptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" }),
  statement: text("statement").notNull(),
  confidence: text("confidence").notNull().default("medium"),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const deliberationReports = pgTable("deliberation_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  inputSnapshot: jsonb("input_snapshot").notNull().default({}),
  synthesis: jsonb("synthesis"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const perspectives = pgTable(
  "perspectives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => deliberationReports.id, { onDelete: "cascade" }),
    seatKey: text("seat_key").notNull(),
    stance: text("stance"),
    risks: jsonb("risks").notNull().default([]),
    recommendation: text("recommendation"),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    dissent: text("dissent"),
    rawOutput: jsonb("raw_output"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("perspectives_report_seat_uidx").on(table.reportId, table.seatKey)],
);

export const assessmentReports = pgTable("assessment_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" }),
  deliberationReportId: uuid("deliberation_report_id").references(
    () => deliberationReports.id,
    { onDelete: "set null" },
  ),
  status: text("status").notNull().default("pending"),
  tradeoffs: jsonb("tradeoffs").notNull().default([]),
  scores: jsonb("scores").notNull().default({}),
  recommendation: text("recommendation"),
  confidence: numeric("confidence", { precision: 4, scale: 3 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const decisionRecords = pgTable("decision_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" })
    .unique(),
  chosenOptions: jsonb("chosen_options").notNull(),
  rationale: text("rationale").notNull(),
  dissent: text("dissent"),
  createdByOperatorId: uuid("created_by_operator_id")
    .notNull()
    .references(() => operators.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Calibration (migration 0002) — nullable for records created before it.
  expectedOutcome: text("expected_outcome"),
  confidencePct: integer("confidence_pct"),
  preMortem: text("pre_mortem"),
  keyAssumptions: jsonb("key_assumptions"),
  reviewDueAt: date("review_due_at", { mode: "string" }),
});

export const outcomeReviews = pgTable("outcome_reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" })
    .unique(),
  verdict: text("verdict").notNull().default(""),
  notes: text("notes").notNull().default(""),
  resultVsExpectation: text("result_vs_expectation"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const lessons = pgTable("lessons", {
  id: uuid("id").defaultRandom().primaryKey(),
  decisionId: uuid("decision_id")
    .notNull()
    .references(() => decisions.id, { onDelete: "cascade" }),
  outcomeReviewId: uuid("outcome_review_id").references(() => outcomeReviews.id, {
    onDelete: "set null",
  }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const schemaMigrations = pgTable("schema_migrations", {
  name: text("name").primaryKey(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const outboxMessages = pgTable("outbox_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobType: text("job_type").notNull(),
  payload: jsonb("payload").notNull().default({}),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
