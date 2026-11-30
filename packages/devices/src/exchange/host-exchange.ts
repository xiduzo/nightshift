import { hostAnswerCosts } from "./host-answer-costs";
import { hostArchive } from "./host-archive";
import type { HostExchangeDeps } from "./host-deps";
import { hostLeases } from "./host-leases";
import { hostRunDoor } from "./host-run-door";
import { hostSpaceAsks } from "./host-space-asks";
import { hostSync } from "./host-sync";
import { hostWork } from "./host-work";
import type { HostExchange } from "./types";

export function createHostExchange(deps: HostExchangeDeps): HostExchange {
	const answerCosts = hostAnswerCosts(deps);
	const shared = { deps, door: hostRunDoor(deps.engine) };
	return {
		...hostSync(shared),
		...answerCosts,
		...hostLeases(deps),
		...hostSpaceAsks(shared),
		...hostArchive(deps),
		...hostWork(deps),
	};
}
