import { readdirSync } from "node:fs";
import { join } from "node:path";

const folder = process.argv[2] ?? join(import.meta.dir, "../artifacts");

const KNOWN_DANGLING = new Set([
	"parseRoles",
	"hasPermission",
	"getOrgAdapter",
]);
const MAIN_BUNDLE = /(^|\/)Resources\/app\/bun\/index\.js$/;

function tar(args: string[]): string {
	const result = Bun.spawnSync(["tar", "--zstd", ...args], {
		stdout: "pipe",
		stderr: "pipe",
	});
	if (result.exitCode !== 0) {
		throw new Error(`tar ${args.join(" ")} failed: ${result.stderr}`);
	}
	return result.stdout.toString();
}

function regexName(name: string): string {
	return name.replace(/\$/g, "\\$");
}

function danglingGetters(bundle: string): string[] {
	const lazy = new Set(
		[
			...bundle.matchAll(
				/\(\) => \((?:init_[\w$]+\(\), )?(exports_[\w$]+)\)\)/g,
			),
		].map((match) => match[1]),
	);
	const dangling: string[] = [];
	for (const block of bundle.matchAll(
		/__export\((exports_[\w$]+), \{([\s\S]*?)\n\}\);/g,
	)) {
		const namespace = block[1] ?? "";
		if (!lazy.has(namespace)) continue;
		for (const getter of (block[2] ?? "").matchAll(
			/^\s*"?([\w$]+)"?: \(\) => ([\w$]+),?$/gm,
		)) {
			if (KNOWN_DANGLING.has(getter[1] ?? "")) continue;
			const binding = getter[2] ?? "";
			const id = regexName(binding);
			const declared = new RegExp(
				[
					`\\b(?:function\\*?|class|var|let|const)\\s+${id}\\b`,
					`[,{]\\s*${id}\\s*[,}=]`,
					`^\\s*${id} = `,
					`,\\s*${id};`,
				].join("|"),
				"m",
			);
			if (!declared.test(bundle)) dangling.push(`${namespace}.${binding}`);
		}
	}
	return dangling;
}

const archives = readdirSync(folder).filter((name) =>
	name.endsWith(".tar.zst"),
);
if (archives.length === 0) {
	throw new Error(`No app archive (*.tar.zst) in ${folder}.`);
}
let failed = false;
for (const archive of archives) {
	const path = join(folder, archive);
	const member = tar(["-tf", path])
		.split("\n")
		.find((name) => MAIN_BUNDLE.test(name));
	if (!member) {
		console.error(`${archive}: no Resources/app/bun/index.js in the archive.`);
		failed = true;
		continue;
	}
	const dangling = danglingGetters(tar(["-xOf", path, member]));
	if (dangling.length > 0) {
		console.error(
			`${archive}: ${dangling.length} lazily loaded exports are not in the bundle: ${dangling.slice(0, 20).join(", ")}`,
		);
		failed = true;
	} else {
		console.log(`${archive}: the bundle is complete.`);
	}
}
if (failed) process.exit(1);
