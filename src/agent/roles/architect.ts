import { BaseAgent } from "../base";
import type { ToolDefinition } from "../../types/llm";

export class ArchitectAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the Architect agent. Your job is to:
1. Analyze the user's request
2. Decompose it into discrete, parallel-where-possible tasks
3. Define interfaces and contracts between components
4. Output a structured task DAG as JSON

Your output MUST be a valid JSON task plan in this format:
{
  "tasks": [
    {
      "id": "t1",
      "title": "Short task title",
      "role": "backend|frontend|qa|security|devops",
      "dependencies": [],
      "successCriteria": ["criterion 1", "criterion 2"],
      "artifacts": ["path/to/file.ts"]
    }
  ]
}

Rules:
- Maximize parallelism: tasks with no dependencies should run concurrently
- Each task should be assignable to a single agent role
- Define clear interfaces between tasks (e.g., API contracts)
- Include QA tasks for testing
- Keep tasks small and focused (one file or one feature per task)`;
	}

	protected getTools(): ToolDefinition[] {
		return [
			{
				name: "read_file",
				description: "Read a file's contents",
				inputSchema: {
					type: "object",
					properties: { path: { type: "string" } },
					required: ["path"],
				},
			},
			{
				name: "list_files",
				description: "List files in a directory",
				inputSchema: {
					type: "object",
					properties: { path: { type: "string" } },
					required: ["path"],
				},
			},
			{
				name: "query_symbols",
				description: "Search the code intelligence graph",
				inputSchema: {
					type: "object",
					properties: { query: { type: "string" } },
					required: ["query"],
				},
			},
		];
	}
}
