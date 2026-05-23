import { describe, test, expect } from "bun:test";
import { parseSkillContent } from "../../../src/skills/parser";

const SAMPLE_SKILL = `# test-skill

## Metadata
- name: test-skill
- description: A test skill for unit testing
- triggers: ["write tests", "TDD", "test first"]
- agents: [qa, backend]

## Workflow
1. Read the requirements
2. Write failing tests [Verify: tests fail]
3. Implement the code
4. Run tests [Verify: tests pass]

## Anti-Rationalization
| Excuse | Counter-Argument |
|---|---|
| "Too simple for tests" | Simple code needs tests too. |
| "I'll test later" | Later never comes. Test now. |
| "Tests slow me down" | Bugs slow you down more. |

## Violation Indicators
- Code without test files
- Only happy path tests
- Mock-heavy tests

## Exit Criteria
- [ ] All functions have tests (verifiable via test output)
- [ ] Coverage is above 80% (verifiable via coverage report)
- [ ] Tests pass in CI (verifiable via build result)
`;

describe("parseSkillContent", () => {
	test("parses skill name from title", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.name).toBe("test-skill");
	});

	test("parses description", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.description).toBe("A test skill for unit testing");
	});

	test("parses triggers", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.triggers).toEqual(["write tests", "TDD", "test first"]);
	});

	test("parses agents", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.agents).toEqual(["qa", "backend"]);
	});

	test("parses workflow steps", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.workflow).toHaveLength(4);
		expect(skill.workflow[0].number).toBe(1);
		expect(skill.workflow[0].instruction).toContain("Read the requirements");
		expect(skill.workflow[1].verificationGate).toContain("tests fail");
	});

	test("parses anti-rationalization table", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.antiRationalization).toHaveLength(3);
		expect(skill.antiRationalization[0].excuse).toContain("Too simple");
		expect(skill.antiRationalization[0].counterArgument).toContain("Simple code");
	});

	test("parses violation indicators", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.violationIndicators).toHaveLength(3);
		expect(skill.violationIndicators[0]).toContain("Code without test files");
	});

	test("parses exit criteria", () => {
		const skill = parseSkillContent(SAMPLE_SKILL);
		expect(skill.exitCriteria).toHaveLength(3);
		expect(skill.exitCriteria[0].description).toContain("All functions have tests");
		expect(skill.exitCriteria[0].evidenceType).toBe("test_output");
		expect(skill.exitCriteria[1].evidenceType).toBe("coverage_report");
		expect(skill.exitCriteria[2].evidenceType).toBe("test_output");
	});
});
