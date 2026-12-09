# Shared development Git workflow

GIT-SYNC-001 preparation, 2026-12-09. The proposed baseline is a normal push of a reviewed Codespaces commit to `development/codespaces-baseline` after owner approval. `main` stays the integration branch. A branch push does not remove the four historical SEC-001 uploads from the public `main` history; provenance, licensing, remote copies, and administrator credential rotation remain separate security work.

## Before the first shared baseline

1. Each developer records `git status --short --branch` and protects local uncommitted work. Antigravity's independent QA-BATCH-03A changes must be committed to its own branch or checkpointed locally before integrating the new baseline. Do not reset, clean, stash, or overwrite the Windows worktree.
2. Codex prepares the exact source-only candidate and reports its commit ID, tree ID, inventory, target branch and security findings. The owner approves that exact push. Do not force push.
3. After the approved branch is published, each developer fetches and reviews the branch before merging it into their own task branch. Merge conflicts in shared documentation are reconciled manually; neither side's notes are discarded.

## Branches and review

- Integration branch: `main`. Merge reviewed task branches through pull requests. Do not treat a pushed development branch as production readiness.
- Frontend: `feature/frontend-report-workflow`, based on the reviewed shared baseline after QA-BATCH-03A is protected. Antigravity owns frontend application files and tests.
- Backend: `feature/backend-ml-integration`, based on the reviewed shared baseline. Codex owns backend files and tests. Model weights and evaluated metrics require separate provenance, redistribution and clinical validation before inclusion or activation.
- Work touching both application trees or API contracts is explicitly allocated and reviewed with the counterpart's handoff. Avoid editing the same application file simultaneously.

Typical task-branch sequence after the baseline is approved and fetched:

```bash
git fetch origin
git switch -c feature/backend-ml-integration origin/development/codespaces-baseline
git status --short
# edit and run focused tests
git add -- <reviewed task paths only>
git diff --cached --check
git diff --cached --name-status
git commit -m "feat: describe reviewed task"
git push -u origin feature/backend-ml-integration
# open a pull request; review and merge to main after checks
```

On Windows, use `feature/frontend-report-workflow` only after protecting QA-BATCH-03A work and inspecting the fetched baseline. If the branch name already exists locally, switch to it instead of creating or resetting it. Fetch and merge the baseline through a reviewed commit or pull request; resolve conflicts without deleting either side's work.

Never commit `.env` files, credentials, runtime uploads, database files, logs, caches, virtual environments, generated builds, or ML artifacts. The repository's `.gitignore` helps prevent accidental additions; `git diff --cached --name-status` and a sensitive-content scan remain required before each push. No application database operation is part of Git synchronization.
