---
trigger: always_on
description: "Automatically commit, push, and verify GitHub CI after completing a feature or fix."
---

# Auto-Ship Rule

When you finish implementing a requested feature, bug fix, or refactor—and the user has not asked you to pause for review first—automatically run the `ship-and-verify` skill before giving your final response.

## When to Trigger Automatically
- All code changes for the current request are complete and local tests pass.
- You have uncommitted changes in the workspace (`git status --porcelain` is non-empty).

## When NOT to Trigger
- The user only asked a question, brainstorm, or implementation plan.
- The work is explicitly paused mid-task or awaiting a user decision.
- You are on `main` or `develop` (switch to a feature/fix/chore branch first—never push directly to `main` or `develop`, and always **squash merge** PRs into both branches).
