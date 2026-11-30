import type { DeviceStore } from "./ports";

export type DescribeDevicePorts = { store: Pick<DeviceStore, "describe"> };

export type DescribeDevice = {
	id: string;
	name: string;
	dev: boolean;
	machine?: string | undefined;
};

export const describeDevice =
	(ports: DescribeDevicePorts) =>
	async (request: DescribeDevice): Promise<void> => {
		await ports.store.describe(request.id, {
			name: request.name,
			dev: request.dev,
			machine: request.dev ? null : request.machine,
		});
	};
