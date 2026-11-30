import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { PlopTypes } from "@turbo/gen";

import { SERVER_PACKAGES } from "../../.dependency-cruiser.mjs";
import { GeneratorRefusal } from "./edits";
import { adapterSteps, type Step, sliceSteps, useCaseSteps } from "./steps";

type Question = PlopTypes.PromptQuestion;

const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const ask = (name: string, message: string, pattern: RegExp): Question => ({
	type: "input",
	name,
	message,
	validate: (answer: string) =>
		pattern.test(answer) || `Not valid: "${answer}". ${message}`,
});

const PACKAGE: Question = {
	type: "list",
	name: "package",
	message: "Which server package?",
	choices: SERVER_PACKAGES,
};

const SLICE = ask(
	"slice",
	"Which slice (its capability, in lower case), or sub-vertical (runs/start)?",
	/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*)?$/,
);

function actionsOf(
	plop: PlopTypes.NodePlopAPI,
	make: (root: string, answers: PlopTypes.Answers) => Step[],
): PlopTypes.DynamicActionsFunction {
	const root = resolve(plop.getPlopfilePath(), "..", "..");
	const templates = join(plop.getPlopfilePath(), "templates");
	return (answers = {}) => {
		try {
			return make(root, answers).map((step) =>
				actionOf(plop, root, templates, step),
			);
		} catch (error) {
			if (!(error instanceof GeneratorRefusal)) throw error;
			const reason = error.message;
			return [
				() => {
					throw new Error(reason);
				},
			];
		}
	};
}

function actionOf(
	plop: PlopTypes.NodePlopAPI,
	root: string,
	templates: string,
	step: Step,
): PlopTypes.ActionType {
	switch (step.kind) {
		case "add":
			return {
				type: "add",
				path: join(root, step.path),
				templateFile: join(templates, step.template),
				data: step.data,
				abortOnFail: true,
			};
		case "append":
			return () => {
				const path = join(root, step.path);
				const template = readFileSync(join(templates, step.template), "utf8");
				const text = existsSync(path) ? `${readFileSync(path, "utf8")}\n` : "";
				mkdirSync(dirname(path), { recursive: true });
				writeFileSync(path, `${text}${plop.renderString(template, step.data)}`);
				return `${step.path} (append)`;
			};
		case "edit":
			return () => {
				const path = join(root, step.path);
				writeFileSync(path, step.edit(readFileSync(path, "utf8")));
				return `${step.path} (edit)`;
			};
		case "format":
			return () => format(root, step.paths);
	}
}

function format(root: string, paths: string[]): string {
	const biome = join(root, "node_modules", ".bin", "biome");
	if (!existsSync(biome)) {
		throw new Error("Biome is not installed here. Run `bun install` first.");
	}
	const run = spawnSync(biome, ["check", "--write", ...paths], {
		cwd: root,
		encoding: "utf8",
	});
	if (run.status !== 0) {
		throw new Error(`Biome found a problem:\n${run.stdout}${run.stderr}`);
	}
	return `${paths.length} files (biome check --write)`;
}

export default function generator(plop: PlopTypes.NodePlopAPI): void {
	plop.setGenerator("slice", {
		description:
			"A new capability slice of a server package, or a sub-vertical of one, in rings, with its first use case",
		prompts: [
			PACKAGE,
			SLICE,
			ask("useCase", "Its first use case (<verb>-<object>)?", KEBAB),
		],
		actions: actionsOf(plop, (root, answers) =>
			sliceSteps(root, {
				package: answers.package,
				slice: answers.slice,
				useCase: answers.useCase,
			}),
		),
	});

	plop.setGenerator("use-case", {
		description: "One more use case in a slice, with its test",
		prompts: [
			PACKAGE,
			SLICE,
			ask("useCase", "Which use case (<verb>-<object>)?", KEBAB),
		],
		actions: actionsOf(plop, (root, answers) =>
			useCaseSteps(root, {
				package: answers.package,
				slice: answers.slice,
				useCase: answers.useCase,
			}),
		),
	});

	plop.setGenerator("adapter", {
		description:
			"A new port of a slice, with its real adapter, its in-memory twin and its contract suite",
		prompts: [
			PACKAGE,
			SLICE,
			ask("port", "Which port (PascalCase)?", /^[A-Z][A-Za-z0-9]*$/),
			ask(
				"tech",
				"What does the real adapter use (drizzle, node, git)?",
				KEBAB,
			),
		],
		actions: actionsOf(plop, (root, answers) =>
			adapterSteps(root, {
				package: answers.package,
				slice: answers.slice,
				port: answers.port,
				tech: answers.tech,
			}),
		),
	});
}
