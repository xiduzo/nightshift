import type { LocalToken } from "../domain/local-token";

export type Sessions<S> = {
	read(headers: Headers): Promise<S | null>;
	hasCookie(headers: Headers): Promise<boolean>;
	withCookie(headers: Headers, token: string): Promise<Headers>;
	latest(personId: string, at: number): Promise<LocalToken | null>;
	create(personId: string): Promise<LocalToken>;
};
