import type { KeptSession, SignedInPerson } from "@/shared/api";

export type SessionCheck = {
	answered: boolean;
	failed: boolean;
	data: KeptSession | null;
};

export type SignInState =
	| { status: "loading" }
	| { status: "signed-out" }
	| { status: "signed-in"; person: SignedInPerson; current: boolean };

export type HostAnswer =
	| { kind: "session"; session: KeptSession }
	| { kind: "none" }
	| { kind: "no-answer"; message: string | null };

type SessionResult = {
	data: { user?: { id: string; name: string; email: string } } | null;
	error: { status: number; message?: string } | null;
};

function refused(status: number): boolean {
	return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function hostAnswerOf(result: SessionResult): HostAnswer {
	if (result.error) {
		return refused(result.error.status)
			? { kind: "none" }
			: { kind: "no-answer", message: result.error.message ?? null };
	}
	const user = result.data?.user;
	if (!user) return { kind: "none" };
	return {
		kind: "session",
		session: { user: { id: user.id, name: user.name, email: user.email } },
	};
}

export function signedInPerson(
	kept: KeptSession | null,
	session: SessionCheck,
): SignedInPerson | null {
	if (session.answered) return session.data?.user ?? null;
	return kept?.user ?? null;
}

export function signInState({
	address,
	kept,
	session,
	restoredPerson,
}: {
	address: string | null | undefined;
	kept: KeptSession | null;
	session: SessionCheck;
	restoredPerson: string | null;
}): SignInState {
	if (address === undefined) return { status: "loading" };
	if (address === null) return { status: "signed-out" };
	const person = signedInPerson(kept, session);
	if (!person) {
		return session.answered || session.failed
			? { status: "signed-out" }
			: { status: "loading" };
	}
	if (restoredPerson !== person.id) return { status: "loading" };
	return { status: "signed-in", person, current: session.answered };
}

export function keptLeft(
	kept: KeptSession | null,
	session: SessionCheck,
): "revoked" | "replaced" | null {
	if (!kept || !session.answered) return null;
	if (!session.data) return "revoked";
	return session.data.user.id === kept.user.id ? null : "replaced";
}
