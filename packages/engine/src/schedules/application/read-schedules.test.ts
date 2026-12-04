import { describe, expect, test } from "bun:test";
import type { Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { atLocal } from "@nightshift/time/testing";
import { allowing } from "../../access/adapters/out/in-memory-access";
import { schedulePorts } from "../test-support";
import { readSchedules } from "./read-schedules";

const P = "project-1";
const SPACE = "space-1";
const ANN = { personId: "person-ann", door: "session" as const };
// biome-ignore lint/suspicious/noTemplateCurlyInString: a secret reference, as a person writes it.
const HOOK_SECRET = "${HOOK_SECRET}";

function nightly(extra: Partial<Schedule> = {}): Schedule {
	return {
		id: "nightly",
		flow: "night",
		inputs: {},
		cron: "0 22 * * *",
		enabled: true,
		...extra,
	};
}

async function project(schedules: Schedule[]) {
	const ports = await schedulePorts(atLocal(2026, 9, 16, 12, 0, 0));
	for (const spaceId of [SPACE, "space-2"]) {
		ports.access.members.join(spaceId, ANN.personId, "member");
	}
	ports.projects.add({ id: P, spaceId: SPACE });
	ports.store.seed(P, { schedules });
	return { ports, read: readSchedules(ports) };
}

describe("Read the schedules", () => {
	test("gives the saved schedules of the project, also those whose flow does not exist", async () => {
		const saved = [
			nightly(),
			nightly({ id: "hook", flow: "gone", webhook: { secret: HOOK_SECRET } }),
		];
		const { read } = await project(saved);
		expect(await read(ANN, { spaceId: SPACE, projectId: P })).toEqual(saved);
	});

	test("a project of another Space, or none, is not found", async () => {
		const { read } = await project([nightly()]);
		for (const asked of [
			read(ANN, { spaceId: "space-2", projectId: P }),
			read(ANN, { spaceId: SPACE, projectId: "no-such-project" }),
		]) {
			const refused = await asked.then(
				() => null,
				(error: unknown) => error,
			);
			expect(refused).toBeInstanceOf(Refusal);
			expect(refused).toMatchObject({ kind: "not-found" });
		}
	});

	test("every Member of the Space may, whatever the role, and nobody else", async () => {
		const { ports, read } = await project([nightly()]);
		expect(
			await ports.access.whoMay(SPACE, (actor) =>
				read(actor, { spaceId: SPACE, projectId: P }),
			),
		).toEqual(allowing("owner", "admin", "member", "viewer"));
	});
});
