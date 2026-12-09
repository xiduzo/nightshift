import type { ApiQueryUtils } from "@nightshift/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import {
	forgetHostAddress,
	forgetKeptQueries,
	forgetKeptSession,
	hostAddressOf,
	type KeptSession,
	keepQueries,
	loadHostAddress,
	needsHttps,
	readKeptSession,
	saveHostAddress,
} from "@/shared/api";
import { type Host, hostAt } from "./host";
import {
	hostAnswerOf,
	keptLeft,
	signedInPerson,
	signInState,
} from "./sign-in-state";

export type Person = { name: string; email: string };

export type HostState =
	| { status: "loading" }
	| { status: "signed-out"; address: string | null }
	| {
			status: "signed-in";
			host: Host;
			person: Person;
			current: boolean;
			check(): void;
	  };

export type SignInResult = "signed-in" | "needs-code";

export type CodeKind = "app" | "backup";

type HostValue = {
	state: HostState;
	signIn(input: {
		address: string;
		email: string;
		password: string;
	}): Promise<SignInResult>;
	verifyCode(code: string, kind: CodeKind): Promise<void>;
	signOut(): Promise<void>;
	forget(): Promise<void>;
};

const HostContext = createContext<HostValue | null>(null);

const UNREACHABLE =
	"Night Shift cannot reach this Host. Check the address, and check that this phone is online.";

function sessionKey(address: string | null | undefined) {
	return ["host", "session", address] as const;
}

function notOfHost(query: { queryKey: readonly unknown[] }): boolean {
	return query.queryKey[0] !== "host";
}

async function readSession(host: Host): Promise<KeptSession | null> {
	const answer = hostAnswerOf(await host.auth.getSession());
	if (answer.kind === "no-answer") {
		throw new Error(answer.message ?? UNREACHABLE);
	}
	return answer.kind === "session" ? answer.session : null;
}

type Start = { address: string | null; kept: KeptSession | null };

async function readStart(): Promise<Start> {
	const address = await loadHostAddress().catch(() => null);
	if (!address) return { address: null, kept: null };
	return { address, kept: await readKeptSession(address) };
}

function useKeptQueries(
	host: Host | null,
	personId: string | undefined,
): string | null {
	const queryClient = useQueryClient();
	const [restored, setRestored] = useState<string | null>(null);
	useEffect(() => {
		if (!host || !personId) return;
		const [stop, restoring] = keepQueries(queryClient, host.address, personId);
		let current = true;
		void restoring.finally(() => {
			if (current) setRestored(personId);
		});
		return () => {
			current = false;
			stop();
			setRestored(null);
		};
	}, [queryClient, host, personId]);
	return host && personId && restored === personId ? personId : null;
}

export function HostProvider({ children }: { children: ReactNode }) {
	const queryClient = useQueryClient();
	const [address, setAddress] = useState<string | null | undefined>();
	const [kept, setKept] = useState<KeptSession | null>(null);
	const pending = useRef<Host | null>(null);

	useEffect(() => {
		void readStart().then((start) => {
			setKept(start.kept);
			setAddress(start.address);
		});
	}, []);

	const host = useMemo(() => (address ? hostAt(address) : null), [address]);

	const session = useQuery({
		queryKey: sessionKey(address),
		enabled: host !== null,
		queryFn: () => (host ? readSession(host) : null),
		networkMode: "always",
	});
	const check = {
		answered: session.data !== undefined,
		failed: session.isError,
		data: session.data ?? null,
	};
	const personId = signedInPerson(kept, check)?.id;
	const restoredPerson = useKeptQueries(host, personId);
	const sign = signInState({ address, kept, session: check, restoredPerson });

	const left = keptLeft(kept, check);
	useEffect(() => {
		if (!left || !kept || !address) return;
		setKept(null);
		queryClient.removeQueries({ predicate: notOfHost });
		if (left === "revoked") {
			void forgetKeptQueries(address, kept.user.id);
			void forgetKeptSession(address);
		}
	}, [left, kept, address, queryClient]);

	const enter = useCallback(
		async (next: Host) => {
			pending.current = null;
			const signedIn = await readSession(next);
			setKept(null);
			await saveHostAddress(next.address);
			queryClient.removeQueries({ predicate: notOfHost });
			queryClient.setQueryData(sessionKey(next.address), signedIn);
			setAddress(next.address);
		},
		[queryClient],
	);

	const signIn = useCallback<HostValue["signIn"]>(
		async ({ address: typed, email, password }) => {
			const address = hostAddressOf(typed);
			if (!address) {
				throw new Error(
					needsHttps(typed)
						? "A Host needs an https:// address. Example: https://nightshift.example.com"
						: "Check the Host address. Example: nightshift.example.com",
				);
			}
			const next = hostAt(address);
			const result = await next.auth.signIn
				.email({ email: email.trim(), password })
				.catch(() => {
					throw new Error(UNREACHABLE);
				});
			if (result.error) {
				throw new Error(
					result.error.status === 403
						? "This address is not a Night Shift Host. Turn on Be a Host in the settings of that computer, then try again."
						: (result.error.message ?? "Check your email and password."),
				);
			}
			if (
				result.data &&
				"twoFactorRedirect" in result.data &&
				result.data.twoFactorRedirect
			) {
				pending.current = next;
				return "needs-code";
			}
			await enter(next);
			return "signed-in";
		},
		[enter],
	);

	const verifyCode = useCallback<HostValue["verifyCode"]>(
		async (code, kind) => {
			const next = pending.current;
			if (!next) throw new Error("Sign in again to get a new code.");
			const twoFactor = next.auth.twoFactor;
			const result = await (kind === "backup"
				? twoFactor.verifyBackupCode({ code: code.trim() })
				: twoFactor.verifyTotp({ code: code.trim() })
			).catch(() => {
				throw new Error(UNREACHABLE);
			});
			if (result.error) {
				throw new Error(
					result.error.message ?? "Check the code and try again.",
				);
			}
			await enter(next);
		},
		[enter],
	);

	const signOut = useCallback(async () => {
		if (!host) return;
		await host.auth.signOut().catch(() => undefined);
		queryClient.setQueryData(sessionKey(host.address), null);
		queryClient.removeQueries({ predicate: notOfHost });
		if (personId) await forgetKeptQueries(host.address, personId);
	}, [host, personId, queryClient]);

	const forget = useCallback(async () => {
		await signOut();
		await forgetHostAddress();
		setAddress(null);
	}, [signOut]);

	const recheck = session.refetch;
	const checkAgain = useCallback(() => void recheck(), [recheck]);

	const state: HostState =
		sign.status === "signed-in" && host
			? {
					status: "signed-in",
					host,
					person: { name: sign.person.name, email: sign.person.email },
					current: sign.current,
					check: checkAgain,
				}
			: sign.status === "signed-out"
				? { status: "signed-out", address: address ?? null }
				: { status: "loading" };

	const value = useMemo(
		() => ({ state, signIn, verifyCode, signOut, forget }),
		[state, signIn, verifyCode, signOut, forget],
	);

	return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export function useHost(): HostValue {
	const value = useContext(HostContext);
	if (!value) {
		throw new Error("useHost needs a HostProvider around it.");
	}
	return value;
}

export function useSignedIn(): {
	host: Host;
	person: Person;
	current: boolean;
	check(): void;
} {
	const { state } = useHost();
	if (state.status !== "signed-in") {
		throw new Error("useSignedIn needs a signed-in Host.");
	}
	return state;
}

export function useHostQueries<T>(factory: (orpc: ApiQueryUtils) => T): T {
	const { host } = useSignedIn();
	return useMemo(() => factory(host.orpc), [factory, host.orpc]);
}
