# Decision Council OS — MVP Realignment Review

**Status:** Approved (authoritative product direction).  
**Role:** Principal Product Architect reset review.  
**Constraint:** Did not generate replacement architecture or code. Treated prior Workspace OS design as hypothesis.

**Vision anchor:** Council Architect → Deliberation Engine → Assessment Engine → Decision Recording → Decision Learning  

**Core workflow:** Decision → Architect Interview → Council Specification → Deliberation → Assessment → Decision Record → Outcome Review  

**Goal:** Decision quality and learning — **not** a personal operating system.

Operational MVP baseline derived from this review: [mvp-rebaseline.md](mvp-rebaseline.md).

---

## Executive Summary

Prior design was a competent **personal decision tracker / collaboration-tinged workspace OS**. It only partially implemented the original product. It over-weighted workflow status, evidence vaulting, advisor collaboration, commitments (tasks), and platform completeness. It under-weighted **Architect Interview → Council Specification**, a first-class **Assessment Engine**, and structured **learning** (assumptions/lessons).

**Verdict:** The original vision can be validated with **well under 50%** of previously planned functionality—if the product is cut back to the five-engine spine (plus Decision container) and collaboration/OS features are removed or deferred.

---

## Product Drift Assessment

### Core value classification (summary)

| Capability | Class |
| --- | --- |
| Architect Interview → CouncilSpecification | **Essential** (was under-specified) |
| Deliberation → DeliberationReport | **Essential** |
| Assessment → AssessmentReport | **Essential** (was missing) |
| DecisionRecord | **Essential** |
| Outcome Review → learning | **Essential** (thin MVP OK) |
| Evidence Vault | Nice / Future |
| Advisors + invitations | Future / collab drift |
| Commitments / Execute | Unnecessary for thesis |
| Rich Profile + Memory retrieval | Future |
| Full status kanban | Simplify / Nice |

### Drift types identified

| Drift | Examples | Action |
| --- | --- | --- |
| Workflow management | Long status matrix; Board as kanban | Collapse lifecycle to engine spine |
| Task management | Commitments, Execute, due inbox | Remove from MVP |
| Knowledge management | Evidence Vault, files, freshness | Defer; notes-in-spec for MVP |
| Collaboration software | Advisors, invitations, Adv.* shell | Remove from MVP; Phase 3+ |
| Personal OS | Home command center; Profile OS; E9 breadth | Defer; thin install |

---

## Domain promotion decisions

| Candidate | Decision |
| --- | --- |
| CouncilSpecification | **Promote** |
| DeliberationReport | **Promote** |
| AssessmentReport | **Promote** |
| Assumption | **Promote** (thin) |
| Experiment | **Defer** (Phase 2) |

---

## Epic categorization (prior E1–E9)

| Epic | Category |
| --- | --- |
| E1 Foundation | MVP (slim) |
| E2 Workspace | MVP (reshape → Architect) |
| E3 Evidence | Phase 2 / remove as epic |
| E4 Council | MVP (→ Deliberation) |
| E5 Record | MVP |
| E6 Execute & Review | Review MVP; Execute **Remove** |
| E7 Advisors | Phase 3 / remove near-term |
| E8 Profile & Memory OS | Thin learning MVP; OS **Phase 2** |
| E9 Self-Host Hardening | Phase 2 |

---

## Final verdict

**Yes** — validate with less than 50% of previously planned functionality.

**Remain:** Decision · Council Architect (Interview + Spec) · Deliberation Engine (Report) · Assessment Engine (Report) · Decision Recording · Decision Learning (Outcome Review + Assumptions/Lessons) · thin Foundation (Operator-only, Postgres, LLM Port, linear UI).

See [mvp-rebaseline.md](mvp-rebaseline.md) for the refactor map and revised MVP baseline.  
See [../backlog/mvp-m1-m5.md](../backlog/mvp-m1-m5.md) for the sole active backlog.
