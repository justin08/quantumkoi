import { createChildLogger } from "../../core/logger";
import { getRateLimiter } from "../rate-limiter";
import type { LLMProvider, CompletionRequest, CompletionChunk } from "../../types/llm";

const log = createChildLogger("llm:base");

export abstract class BaseLLMProvider implements LLMProvider {
	abstract name: string;
	abstract chat(request: CompletionRequest): AsyncGenerator<CompletionChunk>;

	estimateTokens(text: string): number {
		// Rough estimate: ~4 chars per token
		return Math.ceil(text.length / 4);
	}
}

export interface RetryOptions {
	maxRetries: number;
	baseDelayMs: number;
	maxDelayMs: number;
}

const DEFAULT_RETRY: RetryOptions = {
	maxRetries: 3,
	baseDelayMs: 5000,
	maxDelayMs: 60000,
};

export function classifyError(err: unknown): { retryable: boolean; delayMs: number } {
	if (!err || typeof err !== "object") return { retryable: false, delayMs: 0 };

	const status = (err as { status?: number }).status;
	const headers = (err as { headers?: Record<string, string> }).headers;

	if (status === 429) {
		// Rate limit — respect retry-after header
		const retryAfter = headers?.["retry-after"];
		const delayMs = retryAfter ? parseInt(retryAfter) * 1000 : 30000;
		return { retryable: true, delayMs: Math.min(delayMs, 120000) };
	}
	if (status === 529 || status === 503) {
		// Overloaded / service unavailable
		return { retryable: true, delayMs: 20000 };
	}
	if (status && status >= 500) {
		// Server error
		return { retryable: true, delayMs: 10000 };
	}
	return { retryable: false, delayMs: 0 };
}

export async function sleepMs(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function* chatWithRetry(
	provider: BaseLLMProvider,
	chatFn: (request: CompletionRequest) => AsyncGenerator<CompletionChunk>,
	request: CompletionRequest,
	options: RetryOptions = DEFAULT_RETRY,
): AsyncGenerator<CompletionChunk> {
	const limiter = getRateLimiter(provider.name);
	let lastError: unknown;

	for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
		await limiter.acquire();
		try {
			yield* chatFn.call(provider, request);
			return;
		} catch (err) {
			lastError = err;
			const { retryable, delayMs } = classifyError(err);

			if ((err as { status?: number }).status === 429) {
				limiter.backoff(delayMs);
			}

			if (!retryable || attempt >= options.maxRetries) {
				throw err;
			}

			// Exponential backoff with jitter, capped by classified delay
			const backoff = Math.min(
				options.maxDelayMs,
				Math.max(delayMs, options.baseDelayMs * Math.pow(2, attempt)),
			);
			const jitter = backoff * (0.5 + Math.random() * 0.5);

			log.warn(
				{ provider: provider.name, attempt: attempt + 1, delayMs: Math.round(jitter), status: (err as { status?: number }).status },
				"Retrying after error",
			);

			await sleepMs(jitter);
		} finally {
			limiter.release();
		}
	}

	throw lastError;
}
