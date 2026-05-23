import { createChildLogger } from "../core/logger";
import type { AgentId } from "../types/core";
import type { AgentMessage } from "../types/agent";

const log = createChildLogger("orchestrator:communicator");

export type MessageCallback = (message: AgentMessage) => Promise<void>;

export class Communicator {
	private messageQueue: AgentMessage[] = [];
	private callbacks = new Map<string, MessageCallback[]>();

	onMessage(type: AgentMessage["type"], callback: MessageCallback): void {
		const callbacks = this.callbacks.get(type) || [];
		callbacks.push(callback);
		this.callbacks.set(type, callbacks);
	}

	async handleMessage(message: AgentMessage): Promise<void> {
		log.debug(
			{ from: message.from, type: message.type, taskId: message.taskId },
			"Message received",
		);

		this.messageQueue.push(message);

		const callbacks = this.callbacks.get(message.type) || [];
		for (const cb of callbacks) {
			try {
				await cb(message);
			} catch (err) {
				log.error({ type: message.type, error: err }, "Message callback failed");
			}
		}
	}

	getMessages(filter?: { from?: AgentId; type?: AgentMessage["type"] }): AgentMessage[] {
		let messages = this.messageQueue;

		if (filter?.from) {
			messages = messages.filter((m) => m.from === filter.from);
		}
		if (filter?.type) {
			messages = messages.filter((m) => m.type === filter.type);
		}

		return messages;
	}

	getMessageCount(): number {
		return this.messageQueue.length;
	}

	clear(): void {
		this.messageQueue = [];
	}
}
