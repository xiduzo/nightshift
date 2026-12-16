export const MCP_PATH = "/mcp";

export const MCP_SCOPE = "nightshift";

export const MCP_SCOPES = [MCP_SCOPE, "offline_access"] as const;

export const MCP_SIGNED_OUT =
	"This connection names no Person of Night Shift. Connect the MCP server again and sign in.";

export const MCP_LOGIN_PAGE = "/login";

export const MCP_CONSENT_PAGE = "/connect";

export function mcpResourceOf(baseUrl: string): string {
	return new URL(MCP_PATH, baseUrl).href;
}

export function mcpPageOf(page: string, webOrigin: string): string {
	return new URL(page, webOrigin).href;
}
