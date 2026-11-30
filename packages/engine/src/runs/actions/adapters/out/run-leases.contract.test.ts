import { migratedDb } from "@nightshift/db/testing";
import { createLeaseKeeper, createLeaseStore } from "../../../../leases";
import { inMemoryRunLeases } from "./in-memory-run-leases";
import { keeperRunLeases } from "./keeper-run-leases";
import { runLeasesContract } from "./run-leases.contract";

runLeasesContract("in memory", async () => {
	const leases = inMemoryRunLeases();
	return {
		leases,
		take: async (runId, name) => leases.take(runId, name),
		close: async () => {},
	};
});

runLeasesContract(
	"over the lease keeper and its store, on libsql in memory",
	async () => {
		const db = await migratedDb();
		const store = createLeaseStore({ db, now: () => 1_000_000 });
		const keeper = createLeaseKeeper({
			db,
			store,
			hostedElsewhere: async () => false,
			walkerId: async () => "device-here",
			minuteMs: 60_000,
		});
		return {
			leases: keeperRunLeases(keeper),
			async take(runId, name) {
				const run = { id: runId, spaceId: "space-1", title: runId };
				return (await keeper.take(run, { name })).kind === "held";
			},
			close: async () => {},
		};
	},
);
