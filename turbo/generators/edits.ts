export class GeneratorRefusal extends Error {}

export function withImport(text: string, line: string): string {
	return `${line}\n${text}`;
}

export type Opening = {
	opener: RegExp;
	after?: RegExp;
};

export function withMember(
	text: string,
	at: Opening,
	member: readonly string[],
	what: string,
): string {
	const lines = text.split("\n");
	const from = at.after ? lines.findIndex((line) => at.after?.test(line)) : 0;
	const open = lines.findIndex(
		(line, index) => from >= 0 && index >= from && at.opener.test(line),
	);
	const line = lines[open];
	if (line === undefined) {
		throw new GeneratorRefusal(`Cannot find ${what}.`);
	}
	const indent = /^\s*/.exec(line)?.[0] ?? "";
	const inner = member.map((part) => `${indent}\t${part}`);

	if (line.trimEnd().endsWith("{")) {
		const close = lines.findIndex(
			(next, index) => index > open && next.startsWith(`${indent}}`),
		);
		if (close < 0)
			throw new GeneratorRefusal(`Cannot find the end of ${what}.`);
		lines.splice(close, 0, ...inner);
		return lines.join("\n");
	}

	const one = /^(\s*.*\{)\s*(.*?)\s*(\}.*)$/.exec(line);
	if (!one) throw new GeneratorRefusal(`Cannot read ${what}.`);
	const [, head = "", body = "", tail = ""] = one;
	const end = member.at(-1)?.endsWith(";") ? ";" : ",";
	const before = body
		? [`${indent}\t${/[,;]$/.test(body) ? body : `${body}${end}`}`]
		: [];
	lines.splice(open, 1, head, ...before, ...inner, `${indent}${tail}`);
	return lines.join("\n");
}

const key = (name: string) =>
	/^[a-z][a-z0-9]*$/.test(name) ? name : `"${name}"`;

const entryOf = (line: string) =>
	/^\t"?([a-z0-9-]+)"?: /.exec(line)?.[1] ?? null;

export const mapFileOf = (pkg: string) =>
	`scripts/capabilities/packages-${pkg}.ts`;

export function withMapLine(
	text: string,
	pkg: string,
	vertical: string,
	place: string,
): string {
	const lines = text.split("\n");
	const start = lines.findIndex(
		(line) => line.startsWith("export const ") && line.endsWith(" = {"),
	);
	const end = lines.findIndex((line, index) => index > start && line === "};");
	if (start < 0 || end < 0) {
		throw new GeneratorRefusal(
			`${mapFileOf(pkg)}: cannot find the map of packages/${pkg}.`,
		);
	}
	let at = end;
	for (let index = start + 1; index < end; index++) {
		const name = entryOf(lines[index] ?? "");
		if (name === vertical) {
			throw new GeneratorRefusal(
				`${mapFileOf(pkg)}: packages/${pkg} has ${vertical} already.`,
			);
		}
		if (name && name.localeCompare(vertical) > 0 && at === end) at = index;
	}
	lines.splice(at, 0, `\t${key(vertical)}: "${place}",`);
	return lines.join("\n");
}
