import type { MemoryStore } from "./store";
import { createChildLogger } from "../core/logger";

const log = createChildLogger("memory:confidence");

export function calculateConfidence(
	confirmedCount: number,
	contradictedCount: number,
	daysSinceLastSeen: number,
	decayDays: number = 30,
): number {
	// Base confidence from confirmations
	const baseConfidence = Math.min(1.0, confirmedCount * 0.3 + 0.2);

	// Penalty from contradictions
	const contradictionPenalty = 1 - contradictedCount * 0.15;

	// Time decay
	const decayFactor = daysSinceLastSeen > decayDays ? 0.8 : 1.0;

	return Math.max(0, Math.min(1.0, baseConfidence * Math.max(0, contradictionPenalty) * decayFactor));
}

export function confirmObservation(store: MemoryStore, id: string): void {
	const obs = store.getObservation(id);
	if (!obs) return;

	const newConfirmed = obs.confirmedCount + 1;
	const newConfidence = calculateConfidence(
		newConfirmed,
		obs.contradictedCount,
		0,
	);

	store.updateObservation(id, {
		confirmedCount: newConfirmed,
		confidence: newConfidence,
		lastSeenAt: Date.now(),
	});

	log.debug({ id, newConfidence }, "Observation confirmed");
}

export function contradictObservation(store: MemoryStore, id: string): void {
	const obs = store.getObservation(id);
	if (!obs) return;

	const newContradicted = obs.contradictedCount + 1;
	const newConfidence = calculateConfidence(
		obs.confirmedCount,
		newContradicted,
		0,
	);

	store.updateObservation(id, {
		contradictedCount: newContradicted,
		confidence: newConfidence,
		lastSeenAt: Date.now(),
	});

	log.debug({ id, newConfidence }, "Observation contradicted");
}

export function decayAll(store: MemoryStore, decayDays: number = 30): number {
	const cutoff = Date.now() - decayDays * 24 * 60 * 60 * 1000;
	let decayed = 0;

	for (const scope of ["project", "agent", "user"]) {
		const stale = store.getByScope(scope).filter((o) => o.lastSeenAt < cutoff);

		for (const obs of stale) {
			const daysSince = (Date.now() - obs.lastSeenAt) / (24 * 60 * 60 * 1000);
			const newConfidence = calculateConfidence(
				obs.confirmedCount,
				obs.contradictedCount,
				daysSince,
				decayDays,
			);

			if (newConfidence !== obs.confidence) {
				store.updateObservation(obs.id, { confidence: newConfidence });
				decayed++;
			}
		}
	}

	log.info({ decayed }, "Confidence decay applied");
	return decayed;
}
