import { describe, expect, test } from "bun:test";
import { canExpire, noteRefusal } from "./lasting";

describe("noteRefusal", () => {
	test.each([
		"Run `make gen` before the tests, because the API types are generated.",
		"A merge state BLOCKED with all checks green means that a review is required.",
		"The batch endpoints are in AssignmentRestService, not in CaseRestService.",
		"Use bun.",
		"Do not restart the scheduler between 02:00 and 04:00 UTC: the backup runs then.",
		"When PR checks are still pending after an hour, rerun the failed jobs.",
		"Tests that fail with 'expected 2026-12-02 but was 2026-12-01' ran near midnight UTC. Rerun them after midnight.",
		"PZ-100: the date check lives in DateService, so a new caller needs no own check.",
		"The helm-lint log has a harmless 'failed linting' line while the job still passes.",
		"Gebruik altijd de kolomfilters en niet het zoekveld, omdat het zoekveld een overlay opent.",
		"Het veld `sortOrder` van de configuratie is optioneel.",
	])("files a lasting note: %s", (note) => {
		expect(noteRefusal(note)).toBeNull();
	});

	test.each([
		["Done.", "too-short"],
		["8213, 8120, 8125", "only-ids"],
		["It works now after the change.", "not-alone"],
		["Same as the note above, but for the frontend.", "not-alone"],
		["Het werkt nu weer.", "not-alone"],
		[
			"As of 2026-11-30, PR 8213 is still blocked because the adapter has no new release.",
			"one-day",
		],
		[
			"Verified 2026-12-01: the e2e job of PR 8301 is still running.",
			"one-day",
		],
		["Ticket PZ-12506 is done and deployed to test.", "one-day"],
		["I fixed the failing test and pushed the commit.", "one-day"],
		["Sent 14 mails today, 2 bounced.", "one-day"],
		["The build is currently red on main.", "one-day"],
		["Last night's backup finished without errors.", "one-day"],
		["PR 8213 is vandaag gemerged.", "one-day"],
		["De gemeente heeft nog niet gereageerd.", "one-day"],
		["Ik heb de falende test gerepareerd en de commit gepusht.", "one-day"],
	] as const)("refuses %s as %s", (note, reason) => {
		expect(noteRefusal(note)).toBe(reason);
	});
});

describe("canExpire", () => {
	test.each([
		"As of 2026-11-30 the adapter has no release.",
		"The adapter is stuck at 5.107.2.",
		"PR 8213 needs a rebase.",
		"Use the workaround in build.sh for now.",
		"De koppeling is tijdelijk uitgeschakeld.",
	])("says that this can expire: %s", (note) => {
		expect(canExpire(note)).toBe(true);
	});

	test.each([
		"Run `make gen` before the tests.",
		"The batch endpoints are in AssignmentRestService.",
	])("says that this lasts: %s", (note) => {
		expect(canExpire(note)).toBe(false);
	});
});
