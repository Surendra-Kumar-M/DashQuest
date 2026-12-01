# Agent coordination

All AI agents share the repository documentation as project memory. Follow [AGENTS.md](../AGENTS.md), then report findings and status in [CURRENT_STATUS.md](CURRENT_STATUS.md).

## Task ownership

Before work starts, each agent records or reports:

- agent name;
- task and authorized phase;
- files in scope;
- dependencies and conflicts;
- status;
- verification plan.

Use one owner per file by default. A task recommendation is not authorization to execute it.

## Shared-file protection

Coordinate before editing shared or high-impact files, especially:

- `App.tsx`;
- `package.json` and `package-lock.json`;
- `app.json` and `eas.json`;
- core simulation and shared types;
- rendering architecture and common components.

Two agents must not edit the same files simultaneously unless their work is explicitly coordinated. Inspect Git status and diff before and after each task. Preserve uncommitted changes, including untracked files.

## Parallel work

Parallelize only independent tasks with clear file ownership. Identify dependencies first and avoid simultaneous edits to shared files. Review agents are read-only unless explicitly authorized to implement.

## Conflict handling

If another agent's or user's changes overlap the task:

1. Stop before overwriting or reverting anything.
2. Inspect the actual changes and identify the conflicting files/behavior.
3. Report the conflict and coordinate a resolution with the user or owning agent.
4. Resume only within the agreed scope.

Never use destructive Git operations to clear a conflict.

## Handoff

Every agent handoff includes:

- work completed and phase;
- files modified;
- tests run and results;
- tests not run or blocked;
- issues and risks;
- decisions made;
- recommended next action.

Update [CURRENT_STATUS.md](CURRENT_STATUS.md) at task completion. Recommendations do not authorize the next phase or task.
