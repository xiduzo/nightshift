import { type ProfileRef, sameProfileRef } from "@nightshift/flows";

export function backupsWithProfile(
	fallbacks: readonly ProfileRef[] | undefined,
	next: ProfileRef,
): ProfileRef[] | undefined {
	const kept = (fallbacks ?? []).filter(
		(backup) => !sameProfileRef(backup, next),
	);
	return kept.length > 0 ? kept : undefined;
}
