# code-review-and-quality

## Metadata
- name: code-review-and-quality
- description: Systematic code review with quality gates for correctness, readability, and maintainability
- triggers: ["review code", "code review", "quality check", "review PR", "check quality"]
- agents: [qa, backend, frontend, security]

## Workflow
1. Read all changed files and understand the intent of the change
2. Check for correctness — does the code do what it claims to do? [Verify: logic matches requirements]
3. Check for error handling — are all error paths covered? [Verify: error handling present]
4. Check for security — no injection, no exposed secrets, no unsafe operations [Verify: no security issues]
5. Check for readability — clear names, minimal complexity, no dead code [Verify: code is readable]
6. Check for performance — no N+1 queries, no unnecessary allocations, no blocking operations [Verify: no performance issues]
7. Provide actionable feedback with specific line references and suggested fixes

## Anti-Rationalization
| Excuse | Counter-Argument |
|---|---|
| "The code works, that's enough" | Working code that's unreadable is a liability. The next person to touch it (including future you) will introduce bugs. |
| "This is a minor change, no review needed" | Minor changes cause major outages. A one-line config change took down AWS S3 in 2017. Review everything. |
| "I trust the author" | Code review isn't about trust. It's about catching the mistakes everyone makes — typos, off-by-one errors, missed edge cases. |

## Violation Indicators
- Approving without reading all changed files
- No comments or feedback on a non-trivial change
- Skipping security or performance checks
- Rubber-stamp approvals (approved in under 2 minutes for large changes)

## Exit Criteria
- [ ] All changed files have been read and understood (verifiable via review comments)
- [ ] No blocking issues remain unaddressed (verifiable via review summary)
- [ ] Security considerations documented (verifiable via review output)
- [ ] Performance implications noted (verifiable via review output)
