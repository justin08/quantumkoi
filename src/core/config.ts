import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { parse as parseTOML, stringify as stringifyTOML } from "smol-toml";
import { ProjectConfigSchema, type ProjectConfig } from "../types/config";
import { ConfigError } from "./errors";
import { findProjectRoot } from "./project";

const DEFAULT_CONFIG_TOML = `[project]
name = ""
languages = ["typescript"]

[llm]
default_provider = "anthropic"
default_model = "claude-sonnet-4-6"
architect_model = "claude-opus-4-7"
max_parallel_agents = 4

[llm.anthropic]
api_key_env = "ANTHROPIC_API_KEY"

[llm.openai]
api_key_env = "OPENAI_API_KEY"

[llm.deepseek]
api_key_env = "DEEPSEEK_API_KEY"

[llm.kimi]
api_key_env = "MOONSHOT_API_KEY"

[llm.grok]
api_key_env = "XAI_API_KEY"

[llm.gemini]
api_key_env = "GEMINI_API_KEY"

[llm.ollama]
base_url = "http://localhost:11434/v1"
enabled = false

[code_intel]
watch = true
exclude = ["node_modules", "dist", ".git", ".qk"]

[memory]
confidence_decay_days = 30
min_confidence = 0.2
max_memories_per_prompt = 20

[semantic]
provider = "qdrant"
qdrant_url = "http://localhost:6333"
embedding_model = "voyage-code-3"
`;

export function loadConfig(projectRoot?: string): ProjectConfig {
	const { qkDir } = findProjectRoot(projectRoot);
	const configPath = join(qkDir, "config.toml");

	if (!existsSync(configPath)) {
		throw new ConfigError(`Config file not found: ${configPath}`);
	}

	const raw = readFileSync(configPath, "utf-8");
	const parsed = parseTOML(raw);
	const result = ProjectConfigSchema.safeParse(parsed);

	if (!result.success) {
		throw new ConfigError(`Invalid config: ${result.error.message}`, {
			errors: result.error.errors,
		});
	}

	return result.data;
}

export function initProject(dir: string, projectName?: string): string {
	const qkDir = join(dir, ".qk");

	if (existsSync(qkDir)) {
		return qkDir;
	}

	mkdirSync(qkDir, { recursive: true });
	mkdirSync(join(qkDir, "sessions"), { recursive: true });
	mkdirSync(join(qkDir, "worktrees"), { recursive: true });
	mkdirSync(join(qkDir, "cache"), { recursive: true });

	const name = projectName || dir.split("/").pop() || "project";
	const config = DEFAULT_CONFIG_TOML.replace('name = ""', `name = "${name}"`);
	writeFileSync(join(qkDir, "config.toml"), config);

	return qkDir;
}

export function getConfigValue(key: string, projectRoot?: string): unknown {
	const config = loadConfig(projectRoot);
	const parts = key.split(".");
	let current: unknown = config;

	for (const part of parts) {
		if (current === null || current === undefined || typeof current !== "object") {
			return undefined;
		}
		current = (current as Record<string, unknown>)[part];
	}

	return current;
}

export function setConfigValue(key: string, value: string, projectRoot?: string): void {
	const { qkDir } = findProjectRoot(projectRoot);
	const configPath = join(qkDir, "config.toml");
	const raw = readFileSync(configPath, "utf-8");
	const parsed = parseTOML(raw) as Record<string, unknown>;

	const parts = key.split(".");
	let current = parsed;

	for (let i = 0; i < parts.length - 1; i++) {
		if (!(parts[i] in current) || typeof current[parts[i]] !== "object") {
			current[parts[i]] = {};
		}
		current = current[parts[i]] as Record<string, unknown>;
	}

	const lastKey = parts[parts.length - 1];
	// Try to parse as number or boolean
	if (value === "true") current[lastKey] = true;
	else if (value === "false") current[lastKey] = false;
	else if (!isNaN(Number(value)) && value !== "") current[lastKey] = Number(value);
	else current[lastKey] = value;

	writeFileSync(configPath, stringifyTOML(parsed));
}

export { DEFAULT_CONFIG_TOML };
