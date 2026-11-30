import type { FlowNode } from "@nightshift/flows";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@nightshift/ui/components/select";

import { missingDeviceMessage } from "../../draft";
import { Field } from "../form";

export type DeviceChoice = {
	deviceId: string;
	name: string;
	thisDevice: boolean;
	offers?: string[];
	dev?: boolean;
};

export function runsOnDevice(node: FlowNode): boolean {
	switch (node.type) {
		case "agent":
		case "command":
		case "tool":
		case "web-request":
		case "call":
		case "service":
			return true;
		case "decision":
		case "value":
			return node.by === "model";
		default:
			return false;
	}
}

export function withDevice(
	node: FlowNode,
	device: string | undefined,
): FlowNode {
	if (!runsOnDevice(node)) return node;
	const { device: _previous, ...rest } = node as FlowNode & {
		device?: string;
	};
	return (device === undefined ? rest : { ...rest, device }) as FlowNode;
}

const RUN_DEVICE = "__run__";

export type DeviceFieldCopy = {
	label: string;
	hint: string;
	run: string;
	unknown: () => string;
};

const STEP_COPY: DeviceFieldCopy = {
	label: "Device",
	hint: "Pick one of your devices, or a device that someone offers for this profile.",
	run: "The device the run starts on",
	unknown: () => missingDeviceMessage({ type: "command" }),
};

export const SUBFLOW_DEVICE_COPY: DeviceFieldCopy = {
	label: "Runs on",
	hint: "The steps of this Subflow run on the computer you pick, wherever the run runs. Pick one with the folder or tools they need.",
	run: "Where the run runs",
	unknown: () => missingDeviceMessage({ type: "call" }),
};

export function DeviceField({
	id,
	value: chosen,
	devices,
	copy = STEP_COPY,
	onChange,
}: {
	id: string;
	value: string | undefined;
	devices: readonly DeviceChoice[] | undefined;
	copy?: DeviceFieldCopy;
	onChange: (device: string | undefined) => void;
}) {
	const listed = [
		...new Map((devices ?? []).map((d) => [d.deviceId, d])).values(),
	];
	const shown = listed.filter(
		(d) => !d.dev || d.thisDevice || d.deviceId === chosen,
	);
	const unknown =
		chosen !== undefined && !listed.some((d) => d.deviceId === chosen);
	const label = (device: DeviceChoice) => {
		if (device.offers !== undefined && !device.thisDevice) {
			return `${device.name} (offers ${device.offers.join(", ")})`;
		}
		return device.thisDevice ? `${device.name} (this computer)` : device.name;
	};
	const items = [
		{ value: RUN_DEVICE, label: copy.run },
		...(unknown && chosen !== undefined
			? [{ value: chosen, label: "A device that is not in this Space" }]
			: []),
		...shown.map((device) => ({
			value: device.deviceId,
			label: label(device),
		})),
	];
	const error = unknown && devices !== undefined ? copy.unknown() : null;
	return (
		<Field id={id} label={copy.label} optional hint={copy.hint} error={error}>
			<Select
				items={items}
				value={chosen ?? RUN_DEVICE}
				onValueChange={(next) => {
					if (next === null) return;
					onChange(next === RUN_DEVICE ? undefined : next);
				}}
			>
				<SelectTrigger
					id={id}
					className="w-full"
					aria-describedby={`${id}-hint`}
					aria-invalid={error !== null || undefined}
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectGroup>
						{items.map((item) => (
							<SelectItem key={item.value} value={item.value}>
								{item.label}
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>
		</Field>
	);
}
