import { plainLines } from "./plain-lines";
import type { TestCounts, TestRun } from "./test-run-builder";
import { parseBun, parseJest, parseVitest } from "./test-run-js";
import { parseGradle, parseMaven } from "./test-run-jvm";
import { parseCargo, parseGo } from "./test-run-native";
import { parsePytest } from "./test-run-python";

export type {
	TestCase,
	TestCounts,
	TestError,
	TestRun,
	TestRunner,
	TestStatus,
	TestSuite,
} from "./test-run-builder";

const SCAN = { head: 256_000, tail: 768_000 };

const PARSERS = [
	parseBun,
	parseVitest,
	parseJest,
	parsePytest,
	parseGradle,
	parseMaven,
	parseGo,
	parseCargo,
];

export function parseTestRun(output: string): TestRun | null {
	if (!output) return null;
	const lines = plainLines(output, SCAN);
	for (const parse of PARSERS) {
		const run = parse(lines);
		if (run) return run;
	}
	return null;
}

export function testCountsText(counts: TestCounts): string {
	const parts = [
		counts.failed > 0 ? `${counts.failed} failed` : "",
		counts.passed > 0 ? `${counts.passed} passed` : "",
		counts.skipped > 0 ? `${counts.skipped} skipped` : "",
	].filter(Boolean);
	return parts.length > 0 ? parts.join(", ") : "No tests ran";
}
