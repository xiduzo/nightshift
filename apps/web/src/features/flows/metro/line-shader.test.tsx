import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import { LineShader } from "./line-shader";
import type { ShaderLine } from "./line-strips";

const calls: string[] = [];
const context = new Proxy(
	{},
	{
		get(_target, key) {
			if (typeof key !== "string" || key === "then") return undefined;
			if (/^[A-Z_0-9]+$/.test(key)) return 1;
			return () => {
				calls.push(key);
				if (key === "getShaderParameter" || key === "getProgramParameter")
					return true;
				if (key === "getAttribLocation") return 0;
				if (key === "getImageData") return { data: [10, 20, 30, 255] };
				if (key.startsWith("create") || key === "getUniformLocation") return {};
				return undefined;
			};
		},
	},
);

const canvas = HTMLCanvasElement.prototype as unknown as {
	getContext: unknown;
};
const real = {
	getContext: canvas.getContext,
	request: globalThis.requestAnimationFrame,
	cancel: globalThis.cancelAnimationFrame,
};
let waiting = new Map<number, FrameRequestCallback>();
let asked = 0;
let clock = 0;

beforeAll(() => {
	canvas.getContext = () => context;
	globalThis.requestAnimationFrame = (callback) => {
		asked++;
		waiting.set(asked, callback);
		return asked;
	};
	globalThis.cancelAnimationFrame = (id) => {
		waiting.delete(id);
	};
});

afterEach(() => {
	cleanup();
	waiting = new Map();
	calls.length = 0;
});

afterAll(() => {
	canvas.getContext = real.getContext;
	globalThis.requestAnimationFrame = real.request;
	globalThis.cancelAnimationFrame = real.cancel;
});

function frames(count: number): number {
	const before = calls.filter((call) => call === "drawArrays").length;
	for (let at = 0; at < count; at++) {
		const due = [...waiting.values()];
		waiting = new Map();
		clock = Math.max(clock, performance.now()) + 16.7;
		for (const callback of due) callback(clock);
	}
	return calls.filter((call) => call === "drawArrays").length - before;
}

function lineOf(id: string, x: number): ShaderLine {
	return {
		id,
		strip: new Float32Array([x, 0, 0, -1, x, 4, 0, 1, x + 9, 0, 9, -1]),
		color: "red",
		rate: 1,
		alpha: 1,
	};
}

function Shader({
	lines,
	resting,
}: {
	lines: readonly ShaderLine[];
	resting: boolean;
}) {
	return (
		<ReactFlowProvider>
			<LineShader lines={lines} still={false} resting={resting} />
		</ReactFlowProvider>
	);
}

test("the lines move each frame, one draw for each line", () => {
	render(<Shader lines={[lineOf("a", 0), lineOf("b", 20)]} resting={false} />);
	expect(frames(1)).toBe(2);
	calls.length = 0;
	expect(frames(10)).toBe(20);
	expect(calls).not.toContain("vertexAttribPointer");
	expect(calls).not.toContain("bufferData");
});

test("the lines do not move while the Map rests, and move again after", () => {
	const lines = [lineOf("a", 0), lineOf("b", 20)];
	const view = render(<Shader lines={lines} resting={false} />);
	frames(3);
	act(() => view.rerender(<Shader lines={lines} resting />));
	expect(frames(1)).toBe(2);
	expect(frames(30)).toBe(0);
	act(() => view.rerender(<Shader lines={lines} resting={false} />));
	expect(frames(5)).toBe(10);
});

test("a new line shows while the Map rests", () => {
	const lines = [lineOf("a", 0)];
	const view = render(<Shader lines={lines} resting />);
	frames(2);
	expect(frames(5)).toBe(0);
	act(() =>
		view.rerender(<Shader lines={[...lines, lineOf("b", 20)]} resting />),
	);
	expect(frames(5)).toBe(2);
});
