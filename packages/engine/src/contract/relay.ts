import {
	hostVersionWords,
	type OtherVersion,
	Refusal,
} from "@nightshift/refusal";
import type { RunCommandInput } from "./command";
import type { LeaseHost } from "./leases";
import type { StartRunInput } from "./start-run";

export const HOST_UNREACHABLE =
	"The computer that keeps this Space cannot be reached. Try again when it is online.";

export class HostUnreachableError extends Refusal {
	constructor(words: string = HOST_UNREACHABLE) {
		super("unavailable", words);
		this.name = "HostUnreachableError";
	}
}

export class OtherVersionError extends HostUnreachableError {
	constructor(readonly host: OtherVersion) {
		super(hostVersionWords(host));
		this.name = "OtherVersionError";
	}
}

export const OLDER_HOST = hostVersionWords("older");

export class OlderHostError extends Refusal {
	constructor(options?: ErrorOptions) {
		super("unavailable", OLDER_HOST, options);
		this.name = "OlderHostError";
	}
}

export type Relay = {
	command(
		command: RunCommandInput & {
			spaceId: string;
			runId: string;
			walkerId: string;
			personId: string;
		},
	): Promise<void>;
	addProject(input: {
		spaceId: string;
		name: string;
		remote: string;
	}): Promise<{ projectId: string }>;
	addWithoutFolder(input: {
		spaceId: string;
		name: string;
	}): Promise<{ projectId: string }>;
	addClone(input: {
		spaceId: string;
		projectId: string;
		deviceId: string;
		deviceName: string;
	}): Promise<void>;
	reachable(spaceId: string): Promise<boolean>;
	startRun(
		input: StartRunInput & { spaceId: string },
	): Promise<{ runId: string }>;
	leases?: LeaseHost;
};
