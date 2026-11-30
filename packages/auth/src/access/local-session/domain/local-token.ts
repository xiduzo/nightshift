export type SessionOf = { session: { token: string; expiresAt: Date } };

export type LocalToken = { token: string; expiresAt: number };

export type TokenCell = {
	live(now: number): string | null;
	keep(token: LocalToken): string;
	forget(): void;
};

export function createTokenCell(): TokenCell {
	let current: LocalToken | null = null;
	return {
		live: (now) => (current && current.expiresAt > now ? current.token : null),
		keep(token) {
			current = { token: token.token, expiresAt: token.expiresAt };
			return current.token;
		},
		forget() {
			current = null;
		},
	};
}
