import { z } from "zod";

export const ProjectConfigSchema = z.object({
	project: z.object({
		name: z.string(),
		languages: z.array(z.string()).default(["typescript"]),
	}),
	llm: z.object({
		default_provider: z.string().default("anthropic"),
		default_model: z.string().default("claude-sonnet-4-6"),
		architect_model: z.string().default("claude-opus-4-7"),
		max_parallel_agents: z.number().int().min(1).max(10).default(4),
		anthropic: z.object({
			api_key_env: z.string().default("ANTHROPIC_API_KEY"),
		}).default({}),
		openai: z.object({
			api_key_env: z.string().default("OPENAI_API_KEY"),
		}).default({}),
		deepseek: z.object({
			api_key_env: z.string().default("DEEPSEEK_API_KEY"),
		}).default({}),
		kimi: z.object({
			api_key_env: z.string().default("MOONSHOT_API_KEY"),
		}).default({}),
		grok: z.object({
			api_key_env: z.string().default("XAI_API_KEY"),
		}).default({}),
		gemini: z.object({
			api_key_env: z.string().default("GEMINI_API_KEY"),
		}).default({}),
		ollama: z.object({
			base_url: z.string().default("http://localhost:11434/v1"),
			enabled: z.boolean().default(false),
		}).default({}),
	}).default({}),
	code_intel: z.object({
		watch: z.boolean().default(true),
		exclude: z.array(z.string()).default(["node_modules", "dist", ".git", ".qk"]),
	}).default({}),
	memory: z.object({
		confidence_decay_days: z.number().default(30),
		min_confidence: z.number().min(0).max(1).default(0.2),
		max_memories_per_prompt: z.number().int().default(20),
	}).default({}),
	semantic: z.object({
		provider: z.string().default("qdrant"),
		qdrant_url: z.string().default("http://localhost:6333"),
		embedding_model: z.string().default("voyage-code-3"),
	}).default({}),
});

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
