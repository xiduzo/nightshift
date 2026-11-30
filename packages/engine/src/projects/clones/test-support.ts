import { keepPorts } from "../keep/test-support";
import { inMemoryKnownSpaces } from "./adapters/out/in-memory-neighbours";

export async function clonesPorts() {
	return { ...(await keepPorts()), knownSpaces: inMemoryKnownSpaces() };
}
