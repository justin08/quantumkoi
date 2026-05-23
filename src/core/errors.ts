export class QKError extends Error {
	readonly code: string;
	readonly context?: Record<string, unknown>;

	constructor(code: string, message: string, context?: Record<string, unknown>) {
		super(message);
		this.name = "QKError";
		this.code = code;
		this.context = context;
	}
}

export class ConfigError extends QKError {
	constructor(message: string, context?: Record<string, unknown>) {
		super("CONFIG_ERROR", message, context);
		this.name = "ConfigError";
	}
}

export class ProjectNotFoundError extends QKError {
	constructor(path: string) {
		super("PROJECT_NOT_FOUND", `No .qk directory found at or above: ${path}`, { path });
		this.name = "ProjectNotFoundError";
	}
}

export class AgentError extends QKError {
	constructor(message: string, context?: Record<string, unknown>) {
		super("AGENT_ERROR", message, context);
		this.name = "AgentError";
	}
}

export class EditError extends QKError {
	constructor(message: string, context?: Record<string, unknown>) {
		super("EDIT_ERROR", message, context);
		this.name = "EditError";
	}
}

export class AnchorResolutionError extends EditError {
	constructor(anchor: string, file: string) {
		super(`Failed to resolve anchor ${anchor} in ${file}`, { anchor, file });
		this.name = "AnchorResolutionError";
	}
}

export class CodeIntelError extends QKError {
	constructor(message: string, context?: Record<string, unknown>) {
		super("CODE_INTEL_ERROR", message, context);
		this.name = "CodeIntelError";
	}
}

export class OrchestratorError extends QKError {
	constructor(message: string, context?: Record<string, unknown>) {
		super("ORCHESTRATOR_ERROR", message, context);
		this.name = "OrchestratorError";
	}
}
