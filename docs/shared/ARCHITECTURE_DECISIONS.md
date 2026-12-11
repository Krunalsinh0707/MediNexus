# Architecture decision register

## BE-008 — dedicated appointment transaction coordinator (2026-12-11)

Use a dedicated appointment_operations table, not conversation-specific persistence. Key partition is actor/type/UUID with a PostgreSQL transaction advisory lock in medinexus:appointments:v1; row locks and existing unique active slots govern independent keys. The request-level keyed coordinator owns commit/rollback explicitly, and underlying actions never independently commit. A savepoint rolls back action effects before any terminal business rejection is recorded. Persist minimal historical response and versioned HMAC of actor/type/target/applied payload; retain old secrets for safe rotation. Never cache transient/unauthorized/ambiguous outcomes or automatically retry. A missing GET result cannot rule out a delayed request; refresh current appointments before unlocking after terminal reconciliation. Source migration/new metadata are offline verified, and native all-role guarded migration/testing needs one consolidated approval. [Design and procedure](../../backend/docs/be008_appointment_reliability.md).

## BE-ML-001/002 — isolated trusted research worker (2026-12-11, implemented)

Use a per-operation isolated Python 3.13 child with the five exact transferred ML dependencies, rather than changing the application environment. A shared per-root nonblocking file lock bounds child concurrency across API processes; 20-second timeout kills/reaps each child. Pin trusted package/file hashes in source, reject unprotected paths, deserialize only verified bytes, validate estimator classes/features and return actual probabilities. Keep inference disabled and separate from all patient workflows. Approved backend roles are doctor/emergency_doctor/admin/hospital_admin; this intentionally narrows the frontend proposal. Do not repeat the secondary diabetes five-year horizon claim without original-source proof. The host Python runtime was group-writable, so verification used a protected runtime copy without changing host or application dependencies. Deployment stays a separate unverified integration. [Details](../../backend/docs/research_ml.md).

CLOUD-004 final review (2026-12-07): Closed a Docker volume-alias gap: inspect the backing volume, require local driver/scope without options and the exact mountpoint, and reject overlapping or ambiguous application mount paths. Eight added offline regressions pass; no Docker or database request was made.

## ADR-010 — Explicit Linux disposable approval and private artifact boundary

- **Date/status:** 2026-12-07 / CLOUD-004 implemented, UNIT_VERIFIED offline.
- **Decision:** Keep Windows DB-002 as the default unchanged target. Linux is opt-in and requires protected operator-supplied JSON containing independently observed resource identities; no Linux cluster ID or approved resource default is shipped. Validate local Docker identity separately from each database connection, distinguishing host and container ports. Bind Linux fixture manifests to the complete approved profile.
- **Protection:** Reject symlinks, hardlinks, untrusted ownership, permissive leaves/parents and unsupported POSIX ACLs. Current shared Codespace /tmp and workspace parents are unsuitable; use operator-private home storage. Same-UID processes/root remain trusted. Use a fixed local Docker socket, exact cloud-storage exclusions and a protected read-only container password-file mount.
- **Execution:** Single authorized fixture phase per invocation, environment/dotenv isolation, RAM/cgroup gates, identity before locks, preserved transaction/clinical/ownership checks, no automatic retry or cleanup after ambiguity. The wrapper's ephemeral signing key exists only to permit password-hashing imports and does not change application authentication.
- **Consequences:** CLOUD-005 must independently provision/approve resources, helper, credentials and schema; old Windows bootstrap/persisted suites are not automatically portable. No application API contract changes or live integration proof.

## ADR-009 — Completed patient chat operation identity

- **Date / status:** 2026-12-03 / BE-006B source implemented and isolated-test verified; migration and PostgreSQL concurrency not verified.
- **Decision:** For keyed patient conversation creation and patient messages, acquire an actor/type/key transaction-scoped PostgreSQL advisory lock before conversation locks. Match a versioned HMAC of validated canonical request fields, then commit one completed-operation row and validated patient-safe response snapshot in the same transaction as the clinical rows. Use a unique database identity constraint as backstop. Replay checks current authorization and does not rerun clinical or external work; authenticated GET reconciles without patient text in browser storage. Unkeyed and clinician paths remain unchanged.
- **Consequences:** Dedicated stable HMAC keys and retained historical versions are required. The response snapshot duplicates patient-safe clinical content under clinical retention controls. `RESTRICT` FKs prevent silent loss of operation identity; a future hard-delete/tombstone workflow needs separate approval. No operation expiry is implemented. Provider calls before commit may repeat after rollback, and SDK timeout behavior still needs live verification. DB-003, FE-006 and QA-009C remain open.

Purpose: distinguish approved decisions from proposals and record their consequences. Owner: ChatGPT coordinator, with affected agent review. Updated: 2026-11-28. Source: [repository baseline](../../README.md), [root agent instructions](../../AGENTS.md), [appointment scheduling](../../backend/src/appointment_service.py), [pharmacy gateway](../../backend/src/pharmacy_service.py), user DOC-001 request. Related: [roadmap](DEVELOPMENT_ROADMAP.md), [tasks](REMAINING_TASKS.md), [safety](SECURITY_AND_CLINICAL_SAFETY.md). Verification: decisions are governance records; implementation and runtime compliance are NOT_VERIFIED unless linked to tests.

DB-002 preparation decision (not a deployment decision): prefer a separate native PostgreSQL 18.6 cluster on loopback port 55432 with a dedicated data directory and separate roles because the operator has limited RAM. Docker remains a deferred option. An existing application database is excluded. See the DB-002 runbook. Operator authorization for each execution stage remains pending.

## ADR-001 — Antigravity frontend and Codex backend ownership

- **Date / status / approval:** 2026-11-28 / Accepted / explicit DOC-001 instruction.
- **Context / problem:** Concurrent agents can edit the same files or diverge on contracts.
- **Options / decision:** Shared unrestricted edits or bounded ownership; use Antigravity for frontend and Codex for backend, with ChatGPT coordination. Shared config and cross-module work need explicit allocation.
- **Rationale / consequences / risks:** Reduces conflicts; cross-agent handoff may add latency. Agents may read other side but not edit its app files without approved allocation.
- **Affected modules / tasks:** All; DOC-001, FE-001, BE-001, INT-001.

## ADR-002 — Repository-based shared documentation

- **Date / status / approval:** 2026-11-28 / Accepted / explicit DOC-001 instruction.
- **Context / problem:** Conversation context is temporary and repeated analysis is costly.
- **Options / decision:** Conversation-only or repository docs; maintain `docs/shared` with short `SESSION_CONTEXT.md` and task-specific reading.
- **Rationale / consequences / risks:** Persistent state, but stale docs can mislead; record source and date, reconcile rather than overwrite.
- **Affected modules / tasks:** All; DOC-001.

## ADR-003 — API contract-first integration

- **Date / status / approval:** 2026-11-28 / Accepted as coordination protocol in DOC-001; API-specific changes still require review.
- **Context / problem:** UI can assume endpoints and error behavior that backend does not provide.
- **Options / decision:** Parallel assumption or documented backend contract first; publish method, validation, auth, shape, status/errors and compatibility before dependent frontend change.
- **Rationale / consequences / risks:** Prevents disconnected UI; contract inventory is currently static and requires endpoint-specific verification.
- **Affected modules / tasks:** Appointments and every cross-module workflow; BE-002, FE-002, INT-001.

## ADR-004 — Explicit request-level transaction ownership

- **Date / status / approval:** 2026-11-28 / Implemented at source & unit-verified (BE-001); persisted PostgreSQL atomicity pending (`QA-009`, `DB-002`).
- **Context / problem:** Nested rollback in chat cancellation could disturb caller-owned flushed records; nested report-review commits and early initial-message commits broke request atomicity.
- **Options / decision:** Action-level commit/rollback vs. request owner. `process_patient_message()` and `create_conversation()` (when an initial message is supplied) own a single commit/rollback boundary for incoming message, clinical action, DB-backed notifications, audit records, and assistant reply. Expected business rejections (ownership, state, linked-encounter, scheduling conflicts) return safe failure replies and commit the chat/audit record; unexpected infrastructure/DB failures propagate to the owner for rollback and surface as server errors.
- **Rationale / consequences / risks:** Preserves request-level atomicity for DB-backed rows; rollback does not prove the outcome of an ambiguous commit failure, and any future external notification dispatch needs an outbox/delivery contract.
- **Affected modules / tasks:** Chat, appointment, audit; BE-001 (`UNIT_VERIFIED`), QA-009, DB-002, INT-001.

## ADR-005 — No fabricated patient-facing clinical data

- **Date / status / approval:** 2026-11-28 / Accepted; implemented in `PatientDashboard`/`useDashboard` (`FE-001` `UNIT_VERIFIED`), sibling dashboards pending (`FE-003`), live browser verification pending (`QA-010`).
- **Context / problem:** Dashboard source contained fallback measurements, estimated diastolic BP, simulated trends, artificial confidence, and fabricated activities.
- **Options / decision:** Fabricated defaults or unavailable states; render unavailable unless source-backed, preserving unit/time/provenance.
- **Rationale / consequences / risks:** Prevents false clinical impression; UI needs intentional empty/unavailable states across all dashboard consumers (`FE-003`).
- **Affected modules / tasks:** Patient dashboard (`FE-001`), sibling dashboards (`FE-003`), browser E2E (`QA-010`).

## ADR-006 — Pharmacy dispensing safety boundary

- **Date / status / approval:** 2026-11-28 / Accepted / explicit DOC-001 instruction and earlier user safety boundary.
- **Context / problem:** Inventory gateway is unavailable; stock decrement and dispensing atomicity unproved.
- **Options / decision:** Enable partial workflow or keep dispensing disabled; keep disabled pending approved implementation and verification.
- **Rationale / consequences / risks:** Avoids false inventory claims; pharmacy operational scope limited.
- **Affected modules / tasks:** Pharmacy, inventory; BE-003.

## ADR-007 — Synthetic patient data for testing

- **Date / status / approval:** 2026-11-28 / Accepted / explicit user restriction across prior MediNexus work and DOC-001.
- **Context / problem:** Clinical records are sensitive; shared main DB fixtures risk privacy and sequence changes.
- **Options / decision:** Existing real records or synthetic isolated fixtures; use synthetic records only under separately approved target and guard. No DB action authorized by this ADR.
- **Rationale / consequences / risks:** Protects privacy; isolated provisioning remains an operator decision, MRN sequences are nontransactional.
- **Affected modules / tasks:** Integration tests, DB infrastructure; QA-001–QA-008, DB-001.

## ADR-008 — First-release scope and external integrations

- **Date / status / approval:** 2026-11-28 / Proposed / operator decision pending.
- **Context / problem:** PACS, live insurer, payment settlement, approved lab ranges, durable storage and dispensing have different release consequences.
- **Options / decision:** Narrow release with explicit unavailable states; or fund and verify external integrations. Select scope only after clinical/operational sign-off.
- **Rationale / consequences / risks:** Unresolved scope can block acceptance and safe UI claims.
- **Affected modules / tasks:** All; ARCH-001, BE-003/004, INT-003/004/005, OPS-001.
