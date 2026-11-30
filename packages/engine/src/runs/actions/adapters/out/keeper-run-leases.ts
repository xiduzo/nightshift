import type { createLeaseKeeper } from "../../../../leases";
import type { RunLeases } from "../../application/ports";

export type KeeperRunLeasesDeps = Pick<
	ReturnType<typeof createLeaseKeeper>,
	"release"
>;

export function keeperRunLeases(keeper: KeeperRunLeasesDeps): RunLeases {
	return {
		release: (runId, names) => keeper.release(runId, names),
	};
}
