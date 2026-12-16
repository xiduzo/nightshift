import { requireMcpAuth } from "@better-auth/mcp";
import type { Auth } from "../../../auth";

export type McpAnswer = (
	request: Request,
	personId: string | null,
) => Promise<Response>;

export function mcpBearer(
	auth: Auth,
	options: { resource: string; scope: string },
) {
	return (answer: McpAnswer): ((request: Request) => Promise<Response>) =>
		requireMcpAuth(
			auth,
			(request, claims) =>
				answer(request, typeof claims.sub === "string" ? claims.sub : null),
			{ resource: options.resource, requiredScopes: [options.scope] },
		);
}
