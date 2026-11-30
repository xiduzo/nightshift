import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Refusal } from "@nightshift/refusal";
import { baseCheck, type CliCheck, firstLine, probe } from "../../doctor";
import { shellQuoteAlways } from "../../port";

export const PI_READ_TOOLS = ["read", "grep", "find", "ls"] as const;

export function piReadOnlyScript(pi: string): string {
	return [
		"#!/bin/sh",
		"# Night Shift: a read-only session. pi gets its read tools only.",
		`exec ${shellQuoteAlways(pi)} --tools ${PI_READ_TOOLS.join(",")} "$@"`,
		"",
	].join("\n");
}

export async function piReadOnly(
	pi: string,
): Promise<{ executable: string; cleanup: () => Promise<void> }> {
	const dir = await mkdtemp(join(tmpdir(), "nightshift-pi-"));
	const executable = join(dir, "pi");
	await writeFile(executable, piReadOnlyScript(pi), { mode: 0o700 });
	return {
		executable,
		cleanup: () => rm(dir, { recursive: true, force: true }),
	};
}

export function piAcpCommand(): string[] {
	let entry: string | undefined;
	try {
		entry = fileURLToPath(import.meta.resolve("pi-acp"));
	} catch {}
	if (!entry || !existsSync(entry)) {
		throw new Refusal(
			"unavailable",
			"Night Shift cannot start pi on this computer: a part it needs is missing. Install Night Shift again, or run the node on another harness.",
		);
	}
	return [process.execPath, entry];
}

export async function runPiAcp(): Promise<void> {
	// @ts-expect-error pi-acp has no types: it is a program, run when it loads.
	await import("pi-acp");
}

export const PI_MIN_VERSION = "0.81.0";

function olderThan(a: string, b: string): boolean {
	const pa = a.split(".").map(Number);
	const pb = b.split(".").map(Number);
	for (let i = 0; i < 3; i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d !== 0) return d < 0;
	}
	return false;
}

export async function piCheck(bin: string): Promise<CliCheck> {
	const { resolved, ...check } = await baseCheck(bin, "pi");
	if (!resolved || check.problem) return check;
	const printed =
		check.version ?? firstLine((await probe([resolved, "--version"])).stderr);
	const version = printed?.match(/\d+\.\d+\.\d+/)?.[0];
	if (!version) return check;
	if (olderThan(version, PI_MIN_VERSION)) {
		return {
			...check,
			version,
			problem: `pi ${version} is too old. Night Shift needs pi 0.81 or later. Update pi, or enter the path of a newer one.`,
		};
	}
	return { ...check, version };
}

export function piModels(out: { stdout: string; stderr: string }): string[] {
	const text = out.stdout.trim() ? out.stdout : out.stderr;
	return text
		.split("\n")
		.map((line) => line.trim().split(/\s+/))
		.flatMap(([provider, model]) =>
			provider && model && provider !== "provider"
				? [`${provider}/${model}`]
				: [],
		);
}
