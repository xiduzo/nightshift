export type RunningProgram = {
	lines: AsyncIterable<string>;
	exited: Promise<number>;
	kill(): void;
};

export type Programs = {
	which(name: string): string | null;
	spawn(command: readonly string[]): RunningProgram;
};

export function bunPrograms(): Programs {
	return {
		which: (name) => Bun.which(name, { PATH: process.env.PATH ?? "" }),
		spawn(command) {
			const child = Bun.spawn([...command], {
				env: process.env,
				stdin: "ignore",
				stdout: "pipe",
				stderr: "ignore",
			});
			return {
				lines: linesOf(child.stdout),
				exited: child.exited,
				kill: () => child.kill(),
			};
		},
	};
}

async function* linesOf(stream: ReadableStream<Uint8Array>) {
	const decoder = new TextDecoder();
	let rest = "";
	for await (const chunk of stream) {
		rest += decoder.decode(chunk, { stream: true });
		let at = rest.indexOf("\n");
		while (at >= 0) {
			yield rest.slice(0, at).trim();
			rest = rest.slice(at + 1);
			at = rest.indexOf("\n");
		}
	}
	if (rest.trim()) yield rest.trim();
}
