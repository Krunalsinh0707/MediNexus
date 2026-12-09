# Shared development documentation

Purpose: index the repository's persistent coordination record. Owner: ChatGPT/project coordinator. Updated: 2026-11-28. Source: [root instructions](../../AGENTS.md), [backend entry](../../backend/src/api.py), [frontend routes](../../frontend/src/App.jsx). Related: [session context](SESSION_CONTEXT.md), [task register](REMAINING_TASKS.md). Verification: source inspection; no runtime or database check for DOC-001.

The repository is the durable project record. Conversations are temporary coordination; reconcile claims against source before updating status. Read [SESSION_CONTEXT](SESSION_CONTEXT.md) first, then the assigned task and only its relevant handoff/contract sections.

| Document | What to read it for |
|---|---|
| [PROJECT_OVERVIEW](PROJECT_OVERVIEW.md) | Users, scope, goals, and integration boundaries |
| [PROJECT_STATUS](PROJECT_STATUS.md) | Current baseline and module dashboard |
| [SYSTEM_ARCHITECTURE](SYSTEM_ARCHITECTURE.md) | Actual components, request and workflow diagrams |
| [REMAINING_TASKS](REMAINING_TASKS.md) | Stable task IDs, dependencies, acceptance criteria |
| [DEVELOPMENT_ROADMAP](DEVELOPMENT_ROADMAP.md) | Dependency-aware phase order |
| [API_CONTRACTS](API_CONTRACTS.md) | Existing route inventory and proposed contract work |
| [DATABASE_SCHEMA](DATABASE_SCHEMA.md) | Source-defined tables, relationships, and migration chain |
| [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) | Antigravity's changes and backend dependencies |
| [BACKEND_HANDOFF](BACKEND_HANDOFF.md) | Codex's changes and frontend dependencies |
| [INTEGRATION_TRACKER](INTEGRATION_TRACKER.md) | Frontend → API → service → data verification |
| [TEST_RESULTS](TEST_RESULTS.md) | Commands, evidence, and unverified levels |
| [SECURITY_AND_CLINICAL_SAFETY](SECURITY_AND_CLINICAL_SAFETY.md) | Privacy, patient safety, transactions, and risk register |
| [ARCHITECTURE_DECISIONS](ARCHITECTURE_DECISIONS.md) | Proposed and accepted architecture decisions |
| [KNOWN_ISSUES](KNOWN_ISSUES.md) | Confirmed defects and separate verification gaps |
| [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) | Reconciled environment, Docker, startup & troubleshooting guide |
| [DEMO_GUIDE](DEMO_GUIDE.md) | Guarded synthetic demo seed and academic walkthrough |
| [BROWSER_SMOKE_TEST_PLAN](BROWSER_SMOKE_TEST_PLAN.md) | Codespaces browser smoke-test prerequisites and matrix |
| [CHANGELOG](CHANGELOG.md) | Coordinated task changes, not fabricated history |
| [SESSION_CONTEXT](SESSION_CONTEXT.md) | Short resume point for the next session |
| [GIT_SYNC_WORKFLOW](GIT_SYNC_WORKFLOW.md) | Protected Git baseline, task branches, review and merge procedure |

## Quick start and ownership

- **Antigravity:** read [frontend instructions](../../frontend/AGENTS.md), FE task, frontend handoff, and affected contract. Own frontend code/tests.
- **Codex:** read [backend instructions](../../backend/AGENTS.md), BE task, backend handoff, and affected contract. Own backend code/tests.
- **ChatGPT:** reconcile tasks, decisions, contract and integration tracker; allocate cross-module work explicitly.

At session start inspect `git status --short`; preserve concurrent work. At completion record exact verification, update only affected rows/sections, append the handoff and changelog, and condense [SESSION_CONTEXT](SESSION_CONTEXT.md). Use `NOT_VERIFIED` for absent evidence. Report blockers in [REMAINING_TASKS](REMAINING_TASKS.md) and [KNOWN_ISSUES](KNOWN_ISSUES.md); do not silently mark a task complete.

For a backend contract change, Codex documents proposed request/response and errors, compatibility and approval, then implementation and backend evidence. Antigravity consumes the confirmed contract and records frontend evidence; ChatGPT updates [INTEGRATION_TRACKER](INTEGRATION_TRACKER.md) after combined verification. Shared status and task files are updated sequentially. If two edits conflict, inspect both current versions and reconcile with owners; do not overwrite another agent's entry. Separate worktrees require explicit synchronization of approved docs.
