import pino from "pino";

const level = process.env.QK_LOG_LEVEL || "info";

export const logger = pino({
	level,
	transport: level === "debug"
		? { target: "pino-pretty", options: { colorize: true } }
		: undefined,
});

export function createChildLogger(name: string) {
	return logger.child({ component: name });
}
