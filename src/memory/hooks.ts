import { createChildLogger } from "../core/logger";
import type { LifecycleEvent, LifecycleHook } from "../types/memory";

const log = createChildLogger("memory:hooks");

export class MemoryHooks {
	private hooks = new Map<LifecycleEvent, Array<LifecycleHook["handler"]>>();

	on(event: LifecycleEvent, handler: LifecycleHook["handler"]): void {
		const handlers = this.hooks.get(event) || [];
		handlers.push(handler);
		this.hooks.set(event, handlers);
	}

	off(event: LifecycleEvent, handler: LifecycleHook["handler"]): void {
		const handlers = this.hooks.get(event) || [];
		const index = handlers.indexOf(handler);
		if (index >= 0) {
			handlers.splice(index, 1);
		}
	}

	async emit(event: LifecycleEvent, context: Record<string, unknown>): Promise<void> {
		const handlers = this.hooks.get(event) || [];

		log.debug({ event, handlerCount: handlers.length }, "Emitting lifecycle event");

		for (const handler of handlers) {
			try {
				await handler(context);
			} catch (err) {
				log.error({ event, error: err }, "Lifecycle hook handler failed");
			}
		}
	}

	getRegisteredEvents(): LifecycleEvent[] {
		return Array.from(this.hooks.keys());
	}
}
