import { messageOf, Refusal } from "@nightshift/refusal";

export const INTERRUPTED_REASON = "Night Shift stopped while this run ran.";

export const MAX_DAEMON_RESUMES = 3;

export type ResumeSettings = {
	scheduler: boolean;
	resumeInterruptedRuns: boolean;
};

export type ResumeState = {
	daemonResumes: number;
	stopAt: number | null;
	runFolder: boolean;
};

export type ResumeRecord = {
	ownResume(): boolean | undefined;
	placedElsewhere(): boolean;
	awaitsWorktree(): boolean;
	worktreeThere(): Promise<boolean>;
};

export type ResumeFacts = {
	schedulerOn: boolean;
	settings(): ResumeSettings;
	now(): number;
	run: ResumeState;
	record(): Promise<ResumeRecord | null>;
};

export async function resumeBlock(facts: ResumeFacts): Promise<string | null> {
	try {
		if (!facts.schedulerOn || !facts.settings().scheduler) {
			return "schedules are paused.";
		}
		const record = await facts.record();
		if (!record) return "the run's record is missing.";
		const own = record.ownResume();
		if (!(own ?? facts.settings().resumeInterruptedRuns)) {
			return own === false
				? "its flow turns automatic resume off."
				: "automatic resume is off in Settings.";
		}
		const resumes = facts.run.daemonResumes;
		if (resumes >= MAX_DAEMON_RESUMES) {
			return `it continued on its own ${resumes} times in a row, and each time Night Shift stopped again.`;
		}
		const { stopAt } = facts.run;
		if (stopAt !== null && facts.now() >= stopAt) {
			return "its stop time has passed.";
		}
		if (record.placedElsewhere()) return null;
		if (facts.run.runFolder) return null;
		if (record.awaitsWorktree()) return null;
		if (!(await record.worktreeThere())) {
			return "the copy of the project it worked in is gone.";
		}
		return null;
	} catch (error) {
		if (error instanceof Refusal) return error.message;
		return `Night Shift could not check it: ${messageOf(error)}`;
	}
}

export function resumeFailure(error: unknown): string {
	return error instanceof Refusal
		? error.message
		: "something went wrong in Night Shift. Resume the run to try again.";
}

export function interruptedReason(why: string | null): string {
	return why
		? `${INTERRUPTED_REASON} It did not continue on its own: ${why}`
		: INTERRUPTED_REASON;
}
