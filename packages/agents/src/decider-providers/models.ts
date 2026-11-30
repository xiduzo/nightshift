import { deciderAddress, type ModelAddress } from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";
import type { DeciderName } from "../port";
import { reachAddress, type TanstackDeciderOptions } from "./access";
import { type AddressAccess, AddressError } from "./address";
import type { DeciderContext } from "./decider-record";
import { DECIDER_ADAPTERS } from "./registry";

export type DeciderModels = {
	models: string[];
	valueModels: string[];
	listed: number;
	problem: string | null;
};

export async function deciderModels(
	name: DeciderName,
	context: DeciderContext = {},
	at?: AddressAccess,
): Promise<DeciderModels> {
	const spec = DECIDER_ADAPTERS[name];
	const merged = (listed: string[], known: readonly string[]) => [
		...listed,
		...known.filter((m) => !listed.includes(m)),
	];
	const result = (listed: string[], problem: string | null) => ({
		models: merged(listed, spec.models),
		valueModels: spec.value ? merged(listed, spec.value.models ?? []) : [],
		listed: listed.length,
		problem,
	});
	const list =
		at && spec.listAt
			? () => (spec.listAt as NonNullable<typeof spec.listAt>)(at, context)
			: spec.listModels
				? () =>
						(spec.listModels as NonNullable<typeof spec.listModels>)(context)
				: null;
	if (!list) return result([], null);
	try {
		return result([...new Set(await list())], null);
	} catch (error) {
		return result([], messageOf(error));
	}
}

export async function deciderModelsAt(
	name: DeciderName,
	address: ModelAddress,
	options: TanstackDeciderOptions,
): Promise<DeciderModels> {
	const at = await reachAddress(address, options.secret);
	if (!("problem" in at)) return deciderModels(name, options, at);
	const known = await deciderModels(name, {});
	return { ...known, problem: at.problem };
}

function listingReason(error: unknown): "silent" | "refused" | "other" {
	if (error instanceof AddressError) return error.reason;
	const message = messageOf(error);
	if (/\b(401|403)\b|unauthori[sz]ed|forbidden/i.test(message))
		return "refused";
	return "other";
}

export async function checkAddress(
	name: DeciderName,
	address: ModelAddress,
	options: TanstackDeciderOptions,
): Promise<string | null> {
	const spec = DECIDER_ADAPTERS[name];
	if (deciderAddress(name) === null || !spec.listAt) return null;
	const at = await reachAddress(address, options.secret);
	if ("problem" in at) {
		return `It needs the secret ${at.secret}. Add it on the Secrets page.`;
	}
	try {
		await spec.listAt(at, options);
		return null;
	} catch (error) {
		switch (listingReason(error)) {
			case "silent":
				return "Nothing answers there. Start the server, or change the address in Settings.";
			case "refused":
				return address.apiKey
					? `It refuses the API key. Check the secret ${address.apiKey}.`
					: "It wants an API key. Add the secret of its key to the address in Settings.";
			default:
				return null;
		}
	}
}
