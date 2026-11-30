import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { SERVER_PACKAGES } from "../../.dependency-cruiser.mjs";
import { CAPABILITIES, VERTICALS } from "../../scripts/capabilities";
import {
	GeneratorRefusal,
	mapFileOf,
	withImport,
	withMapLine,
	withMember,
} from "./edits";

export type Data = Record<string, string>;

export type Step =
	| { kind: "add"; path: string; template: string; data: Data }
	| { kind: "append"; path: string; template: string; data: Data }
	| { kind: "edit"; path: string; edit: (text: string) => string }
	| { kind: "format"; paths: string[] };

export type SliceAnswers = {
	package: string;
	slice: string;
	useCase: string;
};

export type UseCaseAnswers = {
	package: string;
	slice: string;
	useCase: string;
};

export type AdapterAnswers = {
	package: string;
	slice: string;
	port: string;
	tech: string;
};

const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PASCAL = /^[A-Z][A-Za-z0-9]*$/;

export const camel = (name: string): string =>
	name.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

export const pascal = (name: string): string =>
	camel(name).replace(/^[a-z]/, (letter) => letter.toUpperCase());

export const kebab = (name: string): string =>
	name
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
		.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
		.toLowerCase();

const ACTOR_FROM_ENGINE = ["devices", "notifications", "telemetry"];

function actorOf(
	pkg: string,
	depth: number,
): { application: string; adapters: string } | null {
	if (pkg === "engine") {
		const up = "../".repeat(depth);
		return { application: `../${up}contract`, adapters: `../../${up}contract` };
	}
	if (!ACTOR_FROM_ENGINE.includes(pkg)) return null;
	return { application: "@nightshift/engine", adapters: "@nightshift/engine" };
}

function accessData(pkg: string, depth: number, name: string): Data {
	const up = "../".repeat(depth);
	const port = `${pascal(name)}Access`;
	if (pkg !== "engine") {
		return {
			accessType: `Pick<${port}, "openSpace">`,
			accessImport: `import type { ${port} } from "./ports";`,
			wireAccessImport: `import type { ${port} } from "./application/ports";`,
		};
	}
	return {
		accessType: 'Pick<Access, "openSpace">',
		accessImport: `import type { Access } from "../${up}access";`,
		wireAccessImport: `import type { Access } from "${up}access";`,
		accessFromApplication: `../${up}access`,
		accessFromAdapters: `../../${up}access`,
	};
}

const refuse = (message: string): never => {
	throw new GeneratorRefusal(message);
};

function serverPackage(pkg: string): void {
	if (!SERVER_PACKAGES.includes(pkg)) {
		refuse(
			`"${pkg}" is no server package. Pick one of ${SERVER_PACKAGES.join(", ")}.`,
		);
	}
}

function sliceDir(pkg: string, slice: string) {
	const folders = slice.split("/");
	if (!folders.every((folder) => KEBAB.test(folder))) {
		refuse(
			`Name a slice in lower case with dashes (space-move), and a sub-vertical as <slice>/<folder> (runs/start), not "${slice}".`,
		);
	}
	const dir = `packages/${pkg}/src/${slice}`;
	return {
		dir,
		name: folders.at(-1) as string,
		depth: folders.length,
		wire: `${dir}/wire.ts`,
		ports: `${dir}/application/ports.ts`,
		neighbours: `${dir}/adapters/out/in-memory-neighbours.ts`,
	};
}

function anchors(slice: string) {
	const name = pascal(slice.split("/").at(-1) as string);
	return {
		wireFunction: new RegExp(`^export function wire${name}\\(`),
		useCases: new RegExp(`^export type ${name} = \\{`),
		ports: /^\tconst ports = \{/,
		returned: /^\treturn \{/,
		twins: new RegExp(`^export function inMemory${name}Ports\\(`),
	};
}

function useCaseData(root: string, pkg: string, slice: string, name: string) {
	if (!KEBAB.test(name) || !name.includes("-")) {
		refuse(
			`Name a use case <verb>-<object> in lower case with dashes (answer-gate), not "${name}".`,
		);
	}
	const path = `${sliceDir(pkg, slice).dir}/application/${name}.ts`;
	if (existsSync(join(root, path))) refuse(`${path} exists already.`);
	return {
		path,
		data: {
			useCase: name,
			useCaseCamel: camel(name),
			useCasePascal: pascal(name),
		},
	};
}

type UseCaseShape = "access" | "port" | "plain";

const TEMPLATE_OF: Record<UseCaseShape, { useCase: string; test: string }> = {
	access: { useCase: "use-case", test: "use-case" },
	port: { useCase: "use-case", test: "port-access" },
	plain: { useCase: "plain", test: "plain" },
};

function useCaseFiles(
	pkg: string,
	slice: string,
	useCase: { path: string; data: Data },
	data: Data,
	shape: UseCaseShape,
): { steps: Step[]; paths: string[] } {
	const paths = sliceDir(pkg, slice);
	const at = anchors(slice);
	const { useCaseCamel, useCase: name } = useCase.data;
	const test = useCase.path.replace(/\.ts$/, ".test.ts");
	const all = { ...data, ...useCase.data };
	const editWire = (text: string) =>
		withMember(
			withMember(
				withImport(
					text,
					`import { ${useCaseCamel} } from "./application/${name}";`,
				),
				{ opener: at.useCases },
				[`${useCaseCamel}: ReturnType<typeof ${useCaseCamel}>;`],
				`the type ${pascal(paths.name)} in ${paths.wire}`,
			),
			{ opener: at.returned, after: at.wireFunction },
			[`${useCaseCamel}: ${useCaseCamel}(ports),`],
			`the return of wire${pascal(paths.name)} in ${paths.wire}`,
		);
	const template = TEMPLATE_OF[shape];
	return {
		steps: [
			{
				kind: "add",
				path: useCase.path,
				template: `use-case/${template.useCase}.ts.hbs`,
				data: all,
			},
			{
				kind: "add",
				path: test,
				template: `use-case/${template.test}.test.ts.hbs`,
				data: all,
			},
			{ kind: "edit", path: paths.wire, edit: editWire },
		],
		paths: [useCase.path, test, paths.wire],
	};
}

function sliceData(pkg: string, slice: string): Data {
	serverPackage(pkg);
	const { name, depth } = sliceDir(pkg, slice);
	const actor = actorOf(pkg, depth);
	return {
		slicePascal: pascal(name),
		actorFromApplication: actor?.application ?? "",
		actorFromAdapters: actor?.adapters ?? "",
		...accessData(pkg, depth, name),
	};
}

function declares(root: string, path: string, start: string): boolean {
	const full = join(root, path);
	const text = existsSync(full) ? readFileSync(full, "utf8") : "";
	return new RegExp(`^${start}\\b`, "m").test(text);
}

function shapeOf(root: string, pkg: string, slice: string): UseCaseShape {
	const paths = sliceDir(pkg, slice);
	const name = pascal(paths.name);
	if (
		!declares(root, paths.neighbours, `export function inMemory${name}Ports`)
	) {
		refuse(
			`${paths.neighbours} has no function inMemory${name}Ports: a generated use-case test starts from it. Add it (it returns every port of the slice in memory), or write this use case by hand (docs/steering/STRUCTURE.md, section 9).`,
		);
	}
	if (
		readFileSync(join(root, paths.neighbours), "utf8").includes(
			"access: inMemoryAccess()",
		)
	) {
		return "access";
	}
	const port =
		actorOf(pkg, paths.depth) &&
		declares(root, paths.ports, `export type ${name}Access`);
	return port ? "port" : "plain";
}

function checkEdit(root: string, path: string, edit: (text: string) => string) {
	const full = join(root, path);
	if (!existsSync(full)) {
		refuse(
			`${path} does not exist. Start the slice with "turbo gen slice", or add this by hand (docs/steering/STRUCTURE.md, section 9).`,
		);
	}
	try {
		edit(readFileSync(full, "utf8"));
	} catch (error) {
		if (!(error instanceof GeneratorRefusal)) throw error;
		refuse(`${error.message} Add it by hand.`);
	}
}

function checkNew(root: string, pkg: string, slice: string): void {
	const paths = sliceDir(pkg, slice);
	const [vertical = ""] = slice.split("/");
	const known =
		Boolean(VERTICALS[`packages/${pkg}`]?.[vertical]) ||
		existsSync(join(root, `packages/${pkg}/src/${vertical}`));
	if (paths.depth > 2) {
		refuse(
			`A sub-vertical sits in a vertical (runs/start), not deeper: "${slice}".`,
		);
	}
	if (paths.depth === 2) {
		if (!known) refuse(`packages/${pkg} has no vertical ${vertical}.`);
		if (existsSync(join(root, paths.dir))) {
			refuse(`packages/${pkg}/src/${slice} exists already.`);
		}
		return;
	}
	if (!(slice in CAPABILITIES)) {
		refuse(
			`"${slice}" is no capability of scripts/capabilities.ts. A slice has the name of its capability. Add the capability to CAPABILITIES first, with its word of docs/glossary.md.`,
		);
	}
	if (known) refuse(`packages/${pkg} has a vertical ${slice} already.`);
}

export function sliceSteps(root: string, answers: SliceAnswers): Step[] {
	const { package: pkg, slice } = answers;
	const data = sliceData(pkg, slice);
	if (!actorOf(pkg, 1)) {
		refuse(
			`${pkg} is below the engine, so it has no Actor, and nothing to ask who may act, for a new slice. Shape this slice by hand (docs/steering/STRUCTURE.md, section 9). "turbo gen use-case" and "turbo gen adapter" work in it.`,
		);
	}
	checkNew(root, pkg, slice);
	const paths = sliceDir(pkg, slice);
	const useCase = useCaseData(root, pkg, slice, answers.useCase);
	const inEngine = pkg === "engine";
	const first = useCaseFiles(
		pkg,
		slice,
		useCase,
		data,
		inEngine ? "access" : "port",
	);
	const added = [
		{ path: `${paths.dir}/index.ts`, template: "slice/index.ts.hbs" },
		{ path: paths.wire, template: "slice/wire.ts.hbs" },
		...(inEngine
			? []
			: [{ path: paths.ports, template: "slice/ports-with-access.ts.hbs" }]),
		{
			path: paths.neighbours,
			template: inEngine
				? "slice/in-memory-neighbours.ts.hbs"
				: "slice/in-memory-neighbours-with-access.ts.hbs",
		},
	];
	const map = paths.depth === 1 ? [mapFileOf(pkg)] : [];
	return [
		...added.map((file): Step => ({ kind: "add", ...file, data })),
		...map.map(
			(path): Step => ({
				kind: "edit",
				path,
				edit: (text) => withMapLine(text, pkg, slice, slice),
			}),
		),
		...first.steps,
		{
			kind: "format",
			paths: [
				...new Set([...added.map((file) => file.path), ...map, ...first.paths]),
			],
		},
	];
}

export function useCaseSteps(root: string, answers: UseCaseAnswers): Step[] {
	const { package: pkg, slice } = answers;
	const data = sliceData(pkg, slice);
	const useCase = useCaseData(root, pkg, slice, answers.useCase);
	const shape = shapeOf(root, pkg, slice);
	const { steps, paths } = useCaseFiles(pkg, slice, useCase, data, shape);
	for (const step of steps) {
		if (step.kind === "edit") checkEdit(root, step.path, step.edit);
	}
	return [...steps, { kind: "format", paths }];
}

export function adapterSteps(root: string, answers: AdapterAnswers): Step[] {
	const { package: pkg, slice, port, tech } = answers;
	const data = sliceData(pkg, slice);
	if (!PASCAL.test(port)) {
		refuse(`Name a port in PascalCase (ScheduleStore), not "${port}".`);
	}
	if (!KEBAB.test(tech) || tech === "in-memory" || tech === "in") {
		refuse(
			`Name the technology of the real adapter in lower case with dashes (drizzle, node, flow-document), not "${tech}".`,
		);
	}
	const paths = sliceDir(pkg, slice);
	const portsFile = join(root, paths.ports);
	if (
		existsSync(portsFile) &&
		new RegExp(`^export (?:type|interface) ${port}\\b`, "m").test(
			readFileSync(portsFile, "utf8"),
		)
	) {
		refuse(
			`${paths.ports} has the port ${port} already. The generator starts a new port with its adapters: write the adapters of this one by hand.`,
		);
	}
	const name = kebab(port);
	const out = `${paths.dir}/adapters/out`;
	const real = `${camel(tech)}${port}`;
	const all = {
		...data,
		port,
		portKebab: name,
		portCamel: camel(name),
		tech,
		real,
		realFile: `${tech}-${name}`,
	};
	const database = tech === "drizzle";
	const support = `${paths.dir}/test-support.ts`;
	const supported = existsSync(join(root, support));
	const files = [
		{ path: `${out}/${tech}-${name}.ts`, template: "adapter/real.ts.hbs" },
		...(database
			? [
					{
						path: `${out}/${tech}-${name}.test.ts`,
						template: "adapter/drizzle.test.ts.hbs",
					},
				]
			: [
					{
						path: `${out}/in-memory-${name}.ts`,
						template: "adapter/in-memory.ts.hbs",
					},
					{
						path: `${out}/${name}.contract.ts`,
						template: "adapter/contract.ts.hbs",
					},
					{
						path: `${out}/${name}.contract.test.ts`,
						template: "adapter/contract.test.ts.hbs",
					},
				]),
	];
	for (const file of files) {
		if (existsSync(join(root, file.path)))
			refuse(`${file.path} exists already.`);
	}
	const at = anchors(slice);
	const editWire = (text: string) =>
		withMember(
			withImport(
				text,
				`import { ${real} } from "./adapters/out/${tech}-${name}";`,
			),
			{ opener: at.ports, after: at.wireFunction },
			[`${all.portCamel}: ${real}(),`],
			`the ports of wire${pascal(paths.name)} in ${paths.wire}`,
		);
	const editTwins = (text: string) =>
		withMember(
			withImport(
				text,
				`import { inMemory${port} } from "./in-memory-${name}";`,
			),
			{ opener: at.returned, after: at.twins },
			[`${all.portCamel}: inMemory${port}(),`],
			`the return of inMemory${pascal(paths.name)}Ports in ${paths.neighbours}`,
		);
	const ports = `${camel(paths.name)}Ports`;
	const editSupport = (text: string) =>
		withMember(
			withImport(
				text,
				`import { ${real} } from "./adapters/out/${tech}-${name}";`,
			),
			{
				opener: at.returned,
				after: new RegExp(`^export async function ${ports}\\(`),
			},
			[`${all.portCamel}: ${real}(),`],
			`the return of ${ports} in ${support}`,
		);
	checkEdit(root, paths.wire, editWire);
	checkEdit(root, paths.neighbours, editTwins);
	if (database && supported) checkEdit(root, support, editSupport);
	const bag: Step[] = database
		? [
				...(supported
					? []
					: [
							{
								kind: "add" as const,
								path: support,
								template: "adapter/test-support.ts.hbs",
								data: { ...all, ports },
							},
						]),
				{ kind: "edit", path: support, edit: editSupport },
			]
		: [{ kind: "edit", path: paths.neighbours, edit: editTwins }];
	return [
		{
			kind: "append",
			path: paths.ports,
			template: "adapter/port.ts.hbs",
			data: all,
		},
		...files.map((file): Step => ({ kind: "add", ...file, data: all })),
		{ kind: "edit", path: paths.wire, edit: editWire },
		...bag,
		{
			kind: "format",
			paths: [
				paths.ports,
				...files.map((file) => file.path),
				paths.wire,
				database ? support : paths.neighbours,
			],
		},
	];
}
