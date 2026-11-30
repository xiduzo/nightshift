import { inMemoryAccess } from "../../access/adapters/out/in-memory-access";
import { keepPorts } from "../keep/test-support";
import {
	inMemoryHostRelay,
	inMemoryProjectRuns,
} from "./adapters/out/in-memory-neighbours";

export async function catalogPorts() {
	const access = inMemoryAccess();
	for (const spaceId of ["s1", "s2", "team"]) {
		access.members.join(spaceId, "person-ada", "admin");
	}
	return {
		access,
		...(await keepPorts()),
		relay: inMemoryHostRelay(),
		runs: inMemoryProjectRuns(),
	};
}
