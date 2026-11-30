import { findProgram } from "@nightshift/agents/types";
import { Refusal } from "@nightshift/refusal";

const USER_CANCELED = "-128";

export function canChooseFolder(): boolean {
	return process.platform === "darwin" && findProgram("osascript") !== null;
}

export async function chooseFolder(prompt: string): Promise<string | null> {
	if (process.platform !== "darwin") {
		throw new Refusal(
			"unavailable",
			"This computer cannot open a folder picker. Add the project from GitHub instead.",
		);
	}
	const proc = Bun.spawn(
		[
			"osascript",
			"-e",
			"activate",
			"-e",
			`POSIX path of (choose folder with prompt ${JSON.stringify(prompt)})`,
		],
		{ stdin: "ignore", stdout: "pipe", stderr: "pipe" },
	);
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (exitCode !== 0) {
		if (stderr.includes(USER_CANCELED)) return null;
		throw new Error(
			`osascript could not open the folder picker: ${stderr.trim()}`,
		);
	}
	const path = stdout.trim();
	return path.length > 1 ? path.replace(/\/$/, "") : path;
}
