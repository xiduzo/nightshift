import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Embedded = {
	web: Record<string, string>;
	migrations: Record<string, string>;
};

const state = globalThis as { nightshiftEmbedded?: Embedded };

export function setEmbedded(files: Embedded): void {
	state.nightshiftEmbedded = files;
}

export function embedded(): Embedded | null {
	return state.nightshiftEmbedded ?? null;
}

export async function extractMigrations(
	files: Embedded["migrations"],
	dir: string,
): Promise<string> {
	rmSync(dir, { recursive: true, force: true });
	for (const [path, file] of Object.entries(files)) {
		const target = join(dir, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, await Bun.file(file).bytes());
	}
	return dir;
}

export const PI_ACP_COMMAND = "pi-acp";

export function embeddedPiAcp(): string[] | undefined {
	return embedded() ? [process.execPath, PI_ACP_COMMAND] : undefined;
}
