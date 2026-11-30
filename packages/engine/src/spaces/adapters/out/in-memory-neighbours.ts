import { inMemoryAccess } from "../../../access/adapters/out/in-memory-access";
import { inMemorySpacePolicies } from "./in-memory-space-policies";

export function inMemorySpacesPorts() {
	return {
		access: inMemoryAccess(),
		spacePolicies: inMemorySpacePolicies(),
	};
}
