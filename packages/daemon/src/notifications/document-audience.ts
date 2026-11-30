import type { DocumentOf } from "@nightshift/auth";
import { documentKind } from "@nightshift/engine";

export type DocumentAudience = { personId: string } | { spaceId: string };

export async function documentAudience(
	name: string,
	deps: {
		documentOf(name: string): Promise<DocumentOf | null>;
		personId: string;
	},
): Promise<DocumentAudience | null> {
	const found = documentKind(name);
	if (!found) return null;
	if (found.kind === "device" || found.kind === "device-copy") {
		return { personId: deps.personId };
	}
	const of = await deps.documentOf(name);
	if (!of || of.kind === "device") return null;
	return { spaceId: of.spaceId };
}
