import { type McpServer, mcpServerSchema, nameSchema } from "@nightshift/flows";
import { z } from "zod";
import { REFERENCE } from "./mcp-expansion";

export const connectionInputSchema = z.object({
	name: nameSchema,
	description: z.string().trim().max(500).optional(),
	server: mcpServerSchema,
});
export type ConnectionInput = z.input<typeof connectionInputSchema>;

export type SavedConnection = {
	name: string;
	description: string | null;
	server: McpServer;
	updatedAt: number;
};

export type ConnectionEntry = Omit<SavedConnection, "name">;

const entrySchema = z.object({
	description: z.string().nullable(),
	server: z.unknown(),
	updatedAt: z.number(),
});

export function readConnections(
	entries: Iterable<[string, unknown]>,
): Map<string, SavedConnection> {
	const out = new Map<string, SavedConnection>();
	for (const [name, value] of entries) {
		const entry = entrySchema.safeParse(value);
		if (!entry.success) continue;
		const server = mcpServerSchema.safeParse(entry.data.server);
		if (!server.success) continue;
		out.set(name, {
			name,
			description: entry.data.description,
			server: server.data,
			updatedAt: entry.data.updatedAt,
		});
	}
	return out;
}

export function connectionSave(
	input: ConnectionInput,
	now: () => number,
): SavedConnection {
	const parsed = connectionInputSchema.parse(input);
	return {
		name: parsed.name,
		description: parsed.description || null,
		server: parsed.server,
		updatedAt: now(),
	};
}

export function referencedVariables(server: McpServer): string[] {
	const values = Object.values(
		"command" in server ? (server.env ?? {}) : (server.headers ?? {}),
	);
	const names = new Set<string>();
	for (const value of values) {
		for (const match of value.matchAll(REFERENCE)) {
			if (match[1]) names.add(match[1]);
		}
	}
	return [...names];
}

export function withVariables<Source>(
	connection: SavedConnection,
	sourceOf: (name: string) => Source,
): SavedConnection & { variables: { name: string; source: Source }[] } {
	return {
		...connection,
		variables: referencedVariables(connection.server).map((name) => ({
			name,
			source: sourceOf(name),
		})),
	};
}

export function referencesByName(
	connections: Iterable<SavedConnection>,
): Map<string, string[]> {
	const usedBy = new Map<string, string[]>();
	for (const c of connections) {
		for (const name of referencedVariables(c.server)) {
			usedBy.set(name, [...(usedBy.get(name) ?? []), c.name]);
		}
	}
	return usedBy;
}
