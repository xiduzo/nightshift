import { THIS_COMPUTER } from "../../../../access/adapters/out/in-memory-run-records";
import type { Held } from "../../../../graph";
import { olderNightShift } from "../../../../graph";
import { inMemoryActionPorts } from "../../../actions/adapters/out/in-memory-neighbours";
import { inMemoryMoveDevices } from "./in-memory-move-devices";
import { inMemoryWalkHandover } from "./in-memory-walk-handover";

export {
	ADA,
	FAR,
	SPACE,
	stateOf,
	VIC,
} from "../../../actions/adapters/out/in-memory-neighbours";

export const THIS_DEVICE = "device-here";

export function inMemoryMovePorts() {
	const ports = inMemoryActionPorts();
	const { turns } = ports;
	const hold = turns.hold;
	const held: { runId: string; arrival: boolean }[] = [];
	return {
		...ports,
		turns: Object.assign(turns, {
			hold<T>(
				runId: string,
				work: (held: Held) => Promise<T>,
				options?: { arrival?: boolean },
			): Promise<T> {
				held.push({ runId, arrival: options?.arrival === true });
				return hold(runId, work, options);
			},
		}),
		held,
		devices: inMemoryMoveDevices(),
		handover: inMemoryWalkHandover(THIS_COMPUTER),
		device: { id: THIS_DEVICE },
		olderNightShift,
	};
}

export type InMemoryMovePorts = ReturnType<typeof inMemoryMovePorts>;
