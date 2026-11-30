import type {
	ArchiveHost,
	FeedStep,
	OwnDevice,
	Relay,
	TranscriptEntry,
} from "@nightshift/engine";
import type { OfferCaps } from "./offers";

export type InStep = "in step" | "timed out" | "unreachable";

export type HostRelay = Relay &
	ArchiveHost & {
		follow?(
			step: FeedStep,
			afterSeq: number,
			signal: AbortSignal,
		): AsyncIterable<TranscriptEntry>;
		offer(
			input: OfferCaps & {
				spaceId: string;
				profile: string;
				profileName: string;
				deviceName: string;
			},
		): Promise<void>;
		withdrawOffer(input: { spaceId: string; profile: string }): Promise<void>;
		inStep(
			spaceId: string,
			names: readonly string[],
			options?: { timeoutMs?: number; signal?: AbortSignal },
		): Promise<InStep>;
		devices(input: {
			spaceId: string;
			projectId: string;
		}): Promise<OwnDevice[]>;
	};
