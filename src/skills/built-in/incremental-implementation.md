# incremental-implementation

## Metadata
- name: incremental-implementation
- description: Build features incrementally with working checkpoints, avoiding big-bang implementations
- triggers: ["implement feature", "build", "implement incrementally", "step by step", "incremental"]
- agents: [backend, frontend, devops]

## Workflow
1. Decompose the feature into the smallest independently testable units
2. Implement the first unit — data model or core type definitions [Verify: types compile]
3. Add the next layer — business logic or service functions [Verify: unit tests pass]
4. Add the integration layer — API routes, event handlers, or UI components [Verify: integration works]
5. Add error handling, validation, and edge cases [Verify: error paths tested]
6. Verify the full feature end-to-end [Verify: all acceptance criteria met]

## Anti-Rationalization
| Excuse | Counter-Argument |
|---|---|
| "It's faster to write it all at once" | It feels faster. But debugging a 500-line diff takes longer than debugging five 100-line diffs. Each checkpoint validates your assumptions before you build on them. |
| "The pieces won't work until they're all connected" | Write stubs. Return hardcoded values. Mock dependencies. Each piece should be independently testable even before integration. |
| "I already know the full design" | Good — write it down as types and interfaces first. Then implement against those contracts one piece at a time. |
| "Incremental is more commits and overhead" | Each commit is a save point. When something breaks, you can bisect to find the exact change. Big-bang commits make debugging a nightmare. |

## Violation Indicators
- Single commit with more than 500 lines of new code
- No intermediate test runs between implementation phases
- All features added simultaneously without integration testing
- No type definitions or interfaces created before implementation

## Exit Criteria
- [ ] Feature decomposed into at least 3 independently testable units (verifiable via commit history)
- [ ] Each unit has passing tests before the next unit begins (verifiable via test output)
- [ ] No single commit exceeds 300 lines of new code (verifiable via git log)
- [ ] End-to-end test passes for the complete feature (verifiable via test output)
