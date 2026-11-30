import {
	type Permissions,
	type RequestAccess,
	type Role,
	roleAllows,
	type Session,
} from "@nightshift/auth";
import { admitEvery } from "@nightshift/devices/testing";
import type { SpaceEngine } from "@nightshift/engine";

import type { Context, Services } from "../context";

export type TestContextFields = Partial<Omit<Context, keyof Services>> & {
	[K in keyof Services]?: Partial<Services[K]>;
};

const SERVICES: Record<keyof Services, true> = {
	devices: true,
	exchange: true,
	offers: true,
	db: true,
	engine: true,
	settings: true,
	notifications: true,
	connections: true,
	cliTools: true,
	toolLaunchers: true,
	profiles: true,
	deviceConfig: true,
	configUse: true,
	knowledge: true,
	ollama: true,
	assistant: true,
	checks: true,
	agentSetup: true,
	deciderSetup: true,
	projectSetup: true,
	usage: true,
	daemon: true,
};

export function stub<T extends object>(
	name: string,
	given: Partial<T> = {},
): T {
	return new Proxy(given, {
		get(target, key) {
			if (key in target || typeof key === "symbol" || key === "then") {
				return Reflect.get(target, key);
			}
			throw new Error(
				`This test's ${name} has no ${key}. Give it to the fake (testContext, stub).`,
			);
		},
	}) as T;
}

function signedOut(): RequestAccess {
	const refuse = async (): Promise<never> => {
		throw new Error("This test's request is signed out.");
	};
	return {
		session: null,
		spaceId: null,
		headers: new Headers(),
		hostAccess: { allowed: true },
		can: async () => false,
		roleIn: async () => null,
		setActiveSpace: refuse,
		createSpace: refuse,
		members: {
			invite: refuse,
			cancelInvitation: refuse,
			setRole: refuse,
			remove: refuse,
			accept: refuse,
		},
	};
}

export function testContext(fields: TestContextFields = {}): Context {
	const given: TestContextFields = {
		...fields,
		devices: {
			admit: admitEvery(),
			...fields.devices,
		},
		engine: {
			space: () => stub<SpaceEngine>("Space view"),
			...fields.engine,
		},
		usage: {
			note() {},
			...fields.usage,
		},
	};
	const services = {} as Record<keyof Services, object>;
	for (const key of Object.keys(SERVICES) as (keyof Services)[]) {
		services[key] = stub<object>(key, given[key]);
	}
	return {
		...(services as Services),
		access: fields.access ?? signedOut(),
		fromThisComputer: fields.fromThisComputer ?? false,
		deviceKey: fields.deviceKey ?? null,
		deviceVersion: fields.deviceVersion ?? null,
		askedHost: fields.askedHost ?? null,
		requireTwoFactor: fields.requireTwoFactor ?? false,
		setLogin:
			fields.setLogin ??
			(async () => {
				throw new Error("This test's context has no setLogin.");
			}),
		hasLogin:
			fields.hasLogin ??
			(async () => {
				throw new Error("This test's context has no hasLogin.");
			}),
	};
}

export function accessAs(person: {
	personId: string;
	spaceId: string;
	role: Role;
	name?: string;
}): RequestAccess {
	const { personId, spaceId, role, name = "Ada" } = person;
	const session = {
		user: {
			id: personId,
			name,
			email: `${name.toLowerCase()}@example.com`,
			twoFactorEnabled: false,
		},
		session: { id: `session-${personId}`, userId: personId },
	} as Session;
	return {
		...signedOut(),
		session,
		spaceId,
		can: async (permissions: Permissions, inSpace = spaceId) =>
			inSpace === spaceId && roleAllows(role, permissions),
		roleIn: async (space) => (space === spaceId ? role : null),
	};
}
