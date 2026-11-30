export type Credentials = {
	hasPassword(personId: string): Promise<boolean>;
	personOf(email: string): Promise<string | null>;
	updatePerson(
		personId: string,
		change: { email: string; name?: string; resetTwoFactor?: boolean },
	): Promise<void>;
	forgetSecondFactor(personId: string): Promise<void>;
	savePassword(personId: string, password: string): Promise<void>;
};

export type SessionStore = {
	end(personId: string, sessionId: string): Promise<boolean>;
	live(sessionIds: readonly string[], at: number): Promise<Set<string>>;
};
