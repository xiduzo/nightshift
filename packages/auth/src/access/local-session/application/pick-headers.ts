import type { FindToken } from "./find-token";
import type { Sessions } from "./ports";

export type PickHeadersPorts = {
	sessions: Pick<Sessions<unknown>, "read" | "hasCookie" | "withCookie">;
	findToken: (request: FindToken) => Promise<string>;
};

export type PickHeaders = { personId: string; headers: Headers };

export const pickHeaders =
	(ports: PickHeadersPorts) =>
	async (request: PickHeaders): Promise<Headers> => {
		const { personId, headers } = request;
		const own =
			(await ports.sessions.hasCookie(headers)) &&
			(await ports.sessions.read(headers)) !== null;
		if (own) return headers;
		return ports.sessions.withCookie(
			headers,
			await ports.findToken({ personId }),
		);
	};
