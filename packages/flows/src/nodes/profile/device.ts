import { z } from "zod";
import type { NodeCheck } from "../base";

export const deviceIdSchema = z
	.string({
		error: "A device is named by its id. Choose the device again.",
	})
	.trim()
	.min(1)
	.max(128);

export const placed = { device: deviceIdSchema.optional() };

export const profileRefSchema = z.object(
	{
		device: z.string().trim().min(1).max(128),
		profile: z.string().trim().min(1).max(128),
	},
	{
		error:
			"A profile is named by its device and its id. Pick the profile again.",
	},
);
export type ProfileRef = z.infer<typeof profileRefSchema>;

export const profileFallbacksSchema = z.array(profileRefSchema).max(5);

export function sameProfileRef(a: ProfileRef, b: ProfileRef): boolean {
	return a.device === b.device && a.profile === b.profile;
}

export function checkNodeProfile(
	node: {
		id: string;
		profile?: ProfileRef;
		device?: string;
		fallbacks?: readonly ProfileRef[];
		cascade?: unknown;
	},
	title: string,
	check: NodeCheck,
): void {
	checkProfileFallbacks(node, title, check);
	if (node.profile === undefined) return;
	if (node.device !== undefined) {
		check.error(
			`${title} node "${node.id}" names a device and a profile. The step runs on the profile's device. Remove the device, or the profile.`,
		);
	}
}

function checkProfileFallbacks(
	node: {
		id: string;
		profile?: ProfileRef;
		fallbacks?: readonly ProfileRef[];
		cascade?: unknown;
	},
	title: string,
	check: NodeCheck,
): void {
	const fallbacks = node.fallbacks ?? [];
	if (fallbacks.length === 0) return;
	if (node.cascade !== undefined) {
		check.error(
			`${title} node "${node.id}" has a cascade and backup profiles. The next tier is the backup. Remove the backup profiles.`,
		);
		return;
	}
	const { profile } = node;
	if (profile === undefined) {
		check.error(
			`${title} node "${node.id}" has backup profiles, but no profile of its own. Pick a profile first.`,
		);
		return;
	}
	const seen: ProfileRef[] = [profile];
	for (const fallback of fallbacks) {
		if (seen.some((other) => sameProfileRef(other, fallback))) {
			check.error(
				`${title} node "${node.id}" names the same profile more than once. Remove the backup that repeats it.`,
			);
			return;
		}
		seen.push(fallback);
	}
}

export const placedPlain: readonly string[] = ["device"];

export const nodeProfilePlain: readonly string[] = [
	"profile.device",
	"profile.profile",
	"fallbacks[].device",
	"fallbacks[].profile",
];
