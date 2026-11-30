export type SelfDevice = { id: string; name: string };

export type SelfDeviceHost = {
	name: string;
	platform: string;
	stale?: (name: string) => boolean;
};

export type ComputerFacts = {
	env: Record<string, string | undefined>;
	hostName: string;
	container: boolean;
	platform: string;
	dev?: boolean | undefined;
};

export function hostDeviceName(name: string): string {
	return name.replace(/\.local$/i, "") || "This computer";
}

export function isContainerId(name: string): boolean {
	return /^(?:[0-9a-f]{12}|[0-9a-f]{64})$/.test(name);
}

function addressName(addresses: string | undefined): string | null {
	for (const address of (addresses ?? "").split(",")) {
		try {
			const name = new URL(address.trim()).hostname;
			if (name) return name;
		} catch {}
	}
	return null;
}

export function selfDeviceHost(facts: ComputerFacts): SelfDeviceHost {
	const { env, container } = facts;
	const raw = hostDeviceName(facts.hostName);
	const unnamed = container && isContainerId(raw);
	const chosen = env.NIGHTSHIFT_DEVICE_NAME?.trim();
	const fallback = unnamed
		? addressName(env.NIGHTSHIFT_HOST_ADDRESSES) || "Host"
		: raw;
	const name = chosen || (facts.dev ? `${fallback} (dev)` : fallback);
	return {
		name,
		platform: facts.platform,
		stale: (current) =>
			current !== name &&
			(current === raw ||
				(container && (isContainerId(current) || current === "Host"))),
	};
}
