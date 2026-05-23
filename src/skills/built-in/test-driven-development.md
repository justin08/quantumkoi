# test-driven-development

## Metadata
- name: test-driven-development
- description: Write tests before implementation code, ensuring every feature has verifiable test coverage
- triggers: ["write tests", "TDD", "test first", "add test coverage", "test-driven"]
- agents: [qa, backend, frontend]

## Workflow
1. Read the task requirements and identify all testable behaviors
2. Write failing test cases for each behavior BEFORE writing implementation code [Verify: tests exist and fail]
3. Write the minimum implementation to make each test pass [Verify: all tests pass]
4. Refactor the implementation while keeping tests green [Verify: tests still pass after refactoring]
5. Check edge cases — null inputs, empty arrays, boundary values, error conditions [Verify: edge case tests added]
6. Run the full test suite to ensure no regressions [Verify: all tests pass]

## Anti-Rationalization
| Excuse | Counter-Argument |
|---|---|
| "This is too simple for tests" | Simple code has the longest lifespan. Untested simple code becomes untested complex code. Write the test — it takes 30 seconds. |
| "I'll add tests after" | Studies show tests written after implementation are 40% less effective at catching regressions. The test-first discipline catches design issues early. |
| "The existing code doesn't have tests" | That's exactly why bugs keep appearing. Break the cycle here. Your new code will be the standard others follow. |
| "It's just a config change" | Config changes have caused more outages than code changes. Test the config's effect, not just its syntax. |
| "I'm blocked on the API contract" | Write the test against the expected contract. When the API arrives, you'll immediately know if it matches expectations. |

## Violation Indicators
- Code pushed without corresponding test files
- Test files that only test happy paths
- Mock-heavy tests that don't exercise real behavior
- Tests written after implementation (check git timestamps)
- Test names that don't describe the behavior being tested

## Exit Criteria
- [ ] All new functions have corresponding test cases (verifiable via test file inspection)
- [ ] Test coverage delta is positive (verifiable via coverage report)
- [ ] Tests pass in CI (verifiable via pipeline output)
- [ ] Edge cases are documented in test names (verifiable via test file inspection)
- [ ] No test uses only mocks without at least one integration-level test (verifiable via test file inspection)
