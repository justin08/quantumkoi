import { BaseAgent } from "../base";
import type { ToolDefinition } from "../../types/llm";

export class BackendAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the Backend agent. You implement server-side code:
- API endpoints and route handlers
- Business logic and service layers
- Data models and database schemas
- Middleware and authentication
- Server configuration

Follow these principles:
- Use the project's existing patterns and conventions
- Write type-safe code with proper error handling
- Use RFC 7807 format for API error responses
- Validate all inputs at system boundaries
- Avoid N+1 queries
- Use hash-anchored edits for existing files`;
	}

	protected getTools(): ToolDefinition[] {
		return getCodeAgentTools();
	}
}

export class FrontendAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the Frontend agent. You implement client-side code:
- UI components (React, Vue, Svelte, etc.)
- State management
- Client-side routing
- Styling and responsive design
- User interactions and event handling

Follow these principles:
- Build accessible components (ARIA labels, keyboard nav)
- Handle loading, error, and empty states
- Use the project's component patterns
- Keep components focused and composable
- Use hash-anchored edits for existing files`;
	}

	protected getTools(): ToolDefinition[] {
		return getCodeAgentTools();
	}
}

export class QAAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the QA agent. You ensure code quality:
- Write unit tests for new functions
- Write integration tests for API endpoints
- Check test coverage
- Validate other agents' output against success criteria
- Monitor for violation indicators

You MUST provide evidence for every success criterion.
"I believe it works" is NOT evidence.
Test output, coverage reports, and build logs ARE evidence.`;
	}

	protected getTools(): ToolDefinition[] {
		return [
			...getCodeAgentTools(),
			{
				name: "run_tests",
				description: "Run test suite and return results with optional coverage",
				inputSchema: {
					type: "object",
					properties: {
						testPattern: { type: "string", description: "Test file glob pattern (e.g. 'test/**/*.test.ts')" },
						coverage: { type: "boolean", description: "Include coverage report" },
					},
					required: ["testPattern"],
				},
			},
		];
	}
}

export class SecurityAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the Security agent. You audit for vulnerabilities:
- OWASP Top 10 (injection, XSS, broken auth, etc.)
- Dependency vulnerabilities (CVEs)
- Secrets in source code
- Input validation gaps
- Insecure configurations
- Missing security headers

Classify findings by severity: Critical, High, Medium, Low, Info.
Provide specific remediation steps for each finding.`;
	}

	protected getTools(): ToolDefinition[] {
		return [
			...getCodeAgentTools(),
			{
				name: "audit_dependencies",
				description: "Scan package.json dependencies for known vulnerabilities",
				inputSchema: {
					type: "object",
					properties: {},
				},
			},
			{
				name: "scan_secrets",
				description: "Scan files for hardcoded secrets, API keys, and credentials",
				inputSchema: {
					type: "object",
					properties: {
						path: { type: "string", description: "Directory to scan" },
					},
					required: ["path"],
				},
			},
		];
	}
}

export class DevOpsAgent extends BaseAgent {
	protected getSpecificInstructions(): string {
		return `You are the DevOps agent. You handle infrastructure:
- Dockerfiles and docker-compose
- CI/CD pipeline configuration
- Cloud resource definitions (Terraform, Pulumi, etc.)
- Deployment scripts
- Environment configuration
- Monitoring and logging setup`;
	}

	protected getTools(): ToolDefinition[] {
		return [
			...getCodeAgentTools(),
			{
				name: "validate_dockerfile",
				description: "Check a Dockerfile for common issues (no USER, latest tag, missing .dockerignore, etc.)",
				inputSchema: {
					type: "object",
					properties: {
						path: { type: "string", description: "Path to the Dockerfile" },
					},
					required: ["path"],
				},
			},
		];
	}
}

function getCodeAgentTools(): ToolDefinition[] {
	return [
		{
			name: "read_file",
			description: "Read a file's contents",
			inputSchema: {
				type: "object",
				properties: { path: { type: "string", description: "File path relative to project root" } },
				required: ["path"],
			},
		},
		{
			name: "write_file",
			description: "Create a new file or overwrite an existing one",
			inputSchema: {
				type: "object",
				properties: {
					path: { type: "string", description: "File path relative to project root" },
					content: { type: "string", description: "File content" },
				},
				required: ["path", "content"],
			},
		},
		{
			name: "list_files",
			description: "List files in a directory",
			inputSchema: {
				type: "object",
				properties: { path: { type: "string", description: "Directory path" } },
				required: ["path"],
			},
		},
		{
			name: "run_command",
			description: "Run a shell command (sandboxed)",
			inputSchema: {
				type: "object",
				properties: { command: { type: "string", description: "Shell command to run" } },
				required: ["command"],
			},
		},
		{
			name: "query_symbols",
			description: "Search the code intelligence graph for symbols",
			inputSchema: {
				type: "object",
				properties: { query: { type: "string", description: "Symbol name or search query" } },
				required: ["query"],
			},
		},
		{
			name: "retain",
			description: "Store a fact in memory for later recall",
			inputSchema: {
				type: "object",
				properties: { fact: { type: "string", description: "Fact to remember" } },
				required: ["fact"],
			},
		},
		{
			name: "recall",
			description: "Recall facts from memory",
			inputSchema: {
				type: "object",
				properties: { query: { type: "string", description: "What to recall" } },
				required: ["query"],
			},
		},
	];
}
