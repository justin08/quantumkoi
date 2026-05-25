import { createChildLogger } from "../core/logger";

const log = createChildLogger("llm:ratelimit");

export class RateLimiter {
	private timestamps: number[] = [];
	private readonly maxRequests: number;
	private readonly windowMs: number;
	private readonly maxConcurrent: number;
	private active = 0;

	constructor(options?: { maxRequests?: number; windowMs?: number; maxConcurrent?: number }) {
		this.maxRequests = options?.maxRequests ?? 30;
		this.windowMs = options?.windowMs ?? 60000;
		this.maxConcurrent = options?.maxConcurrent ?? 4;
	}

	async acquire(): Promise<void> {
		// Wait for concurrent slot
		while (this.active >= this.maxConcurrent) {
			await this.sleep(200);
		}

		// Sliding window: purge old timestamps
		const now = Date.now();
		this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);

		// If at capacity, wait until the oldest request exits the window
		if (this.timestamps.length >= this.maxRequests) {
			const oldest = this.timestamps[0];
			const waitMs = (oldest + this.windowMs) - now + 100; // +100ms buffer
			if (waitMs > 0) {
				log.warn({ waitMs, active: this.active, queued: this.timestamps.length }, "Rate limit preventive wait");
				await this.sleep(waitMs);
			}
			// Re-purge after wait
			const afterWait = Date.now();
			this.timestamps = this.timestamps.filter((t) => afterWait - t < this.windowMs);
		}

		this.timestamps.push(Date.now());
		this.active++;
	}

	release(): void {
		this.active = Math.max(0, this.active - 1);
	}

	/**
	 * Back off after a 429 response. Blocks the limiter for the specified duration.
	 */
	backoff(durationMs: number): void {
		// Fill the window with fake timestamps to prevent requests during backoff
		const now = Date.now();
		this.timestamps = [];
		for (let i = 0; i < this.maxRequests; i++) {
			this.timestamps.push(now + durationMs - this.windowMs);
		}
		log.warn({ durationMs }, "Rate limiter backoff applied");
	}

	private sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
}

// Shared global instance per provider
const limiters = new Map<string, RateLimiter>();

export function getRateLimiter(provider: string, options?: { maxRequests?: number; windowMs?: number }): RateLimiter {
	let limiter = limiters.get(provider);
	if (!limiter) {
		limiter = new RateLimiter(options);
		limiters.set(provider, limiter);
	}
	return limiter;
}
