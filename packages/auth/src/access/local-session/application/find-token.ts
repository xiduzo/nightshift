import type { TokenCell } from "../domain/local-token";
import type { Sessions } from "./ports";

export type FindTokenPorts = {
	sessions: Pick<Sessions<unknown>, "latest" | "create">;
	token: TokenCell;
	now: () => number;
};

export type FindToken = { personId: string };

export const findToken =
	(ports: FindTokenPorts) =>
	async (request: FindToken): Promise<string> => {
		const now = ports.now();
		const live = ports.token.live(now);
		if (live !== null) return live;
		const found =
			(await ports.sessions.latest(request.personId, now)) ??
			(await ports.sessions.create(request.personId));
		return ports.token.keep(found);
	};
