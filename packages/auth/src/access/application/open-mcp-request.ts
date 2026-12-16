import { Refusal } from "@nightshift/refusal";
import { MCP_SIGNED_OUT } from "../domain/mcp-resource";
import type { SessionOf } from "../domain/space-access";
import type { HostPolicy } from "../host-access";
import type { OpenRequest, RequestAccessOf } from "./open-request";
import type { PersonSessions } from "./ports";

export type OpenMcpRequestPorts<S> = {
	personSessions: PersonSessions;
	openRequest(request: OpenRequest<S>): Promise<RequestAccessOf<S>>;
};

export type OpenMcpRequest = {
	personId: string | null;
	policy: HostPolicy;
};

export const openMcpRequest =
	<S extends SessionOf>(ports: OpenMcpRequestPorts<S>) =>
	async (request: OpenMcpRequest): Promise<RequestAccessOf<S>> => {
		const { personId, policy } = request;
		if (!personId) throw new Refusal("signed-out", MCP_SIGNED_OUT);
		const access = await ports.openRequest({
			headers: await ports.personSessions.headersOf(personId),
			local: null,
			policy,
		});
		if (access.session?.user.id !== personId) {
			throw new Refusal("signed-out", MCP_SIGNED_OUT);
		}
		if (!access.hostAccess.allowed) {
			throw new Refusal("forbidden", access.hostAccess.message);
		}
		return access;
	};
