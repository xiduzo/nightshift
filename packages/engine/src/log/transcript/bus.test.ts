import { describe, expect, test } from "bun:test";
import { createRunBus } from "./bus";

describe("a bus listener that throws", () => {
	test("leaves a trace in the log, and the next listener still hears the item", () => {
		const warned: { line: string; error: unknown }[] = [];
		const bus = createRunBus({
			warn: (line, error) => warned.push({ line, error }),
		});
		const broken = new Error("listener broke");
		const heard: string[] = [];
		bus.subscribe("r1", () => {
			throw broken;
		});
		bus.subscribe("r1", (item) => heard.push(item.kind));
		bus.publish("r1", { kind: "status-changed" });
		expect(heard).toEqual(["status-changed"]);
		expect(warned).toHaveLength(1);
		expect(warned[0]?.error).toBe(broken);
		expect(warned[0]?.line).toContain("r1");
	});
});
