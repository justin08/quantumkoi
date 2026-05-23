export interface Skill {
	name: string;
	description: string;
	triggers: string[];
	agents: string[];
	workflow: WorkflowStep[];
	antiRationalization: AntiRationalizationEntry[];
	violationIndicators: string[];
	exitCriteria: ExitCriterion[];
}

export interface WorkflowStep {
	number: number;
	instruction: string;
	verificationGate?: string;
}

export interface AntiRationalizationEntry {
	excuse: string;
	counterArgument: string;
}

export interface ExitCriterion {
	description: string;
	evidenceType: "test_output" | "build_result" | "coverage_report" | "screenshot" | "log" | "manual";
}
