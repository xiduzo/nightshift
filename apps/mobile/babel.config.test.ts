/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { join } from "node:path";

const fromApp = createRequire(join(import.meta.dir, "babel.config.js"));
const fromBabelPlugin = createRequire(
	fromApp.resolve("@babel/plugin-transform-parameters"),
);
const babel = fromBabelPlugin("@babel/core");

function built(code: string): string {
	return babel.transformSync(code, {
		babelrc: false,
		configFile: false,
		filename: "screen.tsx",
		parserOpts: { plugins: ["typescript", "jsx"] },
		plugins: [fromApp("./babel.config.js").plugins[0]],
	}).code;
}

describe("the imports of the phone app", () => {
	test("an icon comes from its own file, also by an older name", () => {
		expect(
			built(
				'import { CircleCheck, AlertTriangle as Warn } from "lucide-react-native";',
			),
		).toBe(
			[
				'import { default as CircleCheck } from "lucide-react-native/icons/circle-check";',
				'import { default as Warn } from "lucide-react-native/icons/triangle-exclamation-point";',
			].join("\n"),
		);
	});

	test("a date function comes from its own file", () => {
		expect(built('import { format } from "date-fns";')).toBe(
			'import { format } from "date-fns/format";',
		);
	});

	test("a type next to an icon stays a type import", () => {
		expect(
			built('import { Check, type LucideIcon } from "lucide-react-native";'),
		).toBe(
			[
				'import { default as Check } from "lucide-react-native/icons/check";',
				'import type { LucideIcon } from "lucide-react-native";',
			].join("\n"),
		);
	});

	test("an import of the whole package fails the build", () => {
		expect(() =>
			built('import * as icons from "lucide-react-native";'),
		).toThrow("puts the whole package in the app");
		expect(() =>
			built('import { NoSuchIcon } from "lucide-react-native";'),
		).toThrow("puts the whole package in the app");
	});
});
