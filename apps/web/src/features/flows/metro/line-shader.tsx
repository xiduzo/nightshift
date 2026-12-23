import { useStoreApi } from "@xyflow/react";
import { useEffect, useRef } from "react";
import { MARCH, type ShaderLine } from "./line-strips";
import { METRO } from "./metro-model";

const VERTEX = `#version 300 es
in vec2 aPos;
in float aAlong;
in float aAcross;
uniform vec3 uView;
uniform vec2 uSize;
out float vAlong;
out float vAcross;
void main() {
	vec2 screen = aPos * uView.z + uView.xy;
	vec2 clip = screen / uSize * 2.0 - 1.0;
	gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
	vAlong = aAlong;
	vAcross = aAcross;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in float vAlong;
in float vAcross;
uniform vec4 uColor;
uniform float uPhase;
uniform float uStep;
uniform float uDepth;
uniform float uGap;
out vec4 color;
void main() {
	float u = (vAlong + abs(vAcross) * uDepth) / uStep - uPhase;
	float f = fract(u);
	float w = max(fwidth(u), 1e-4);
	float gap = uGap / uStep;
	float segment = smoothstep(gap - w * 0.5, gap + w * 0.5, f)
		* (1.0 - smoothstep(1.0 - w, 1.0, f));
	float side = clamp((1.0 - abs(vAcross)) / max(fwidth(vAcross), 1e-4), 0.0, 1.0);
	float alpha = uColor.a * segment * side;
	color = vec4(uColor.rgb * alpha, alpha);
}`;

type Drawn = {
	buffer: WebGLBuffer;
	shape: WebGLVertexArrayObject;
	count: number;
	phase: number;
	alpha: number;
	strip: Float32Array;
};

let support: boolean | null = null;

export function canShadeLines(): boolean {
	if (support === null) {
		try {
			support =
				typeof document !== "undefined" &&
				document.createElement("canvas").getContext("webgl2") !== null;
		} catch {
			support = false;
		}
	}
	return support;
}

export function LineShader({
	lines,
	still,
	resting,
}: {
	lines: readonly ShaderLine[];
	still: boolean;
	resting: boolean;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const store = useStoreApi();
	const current = useRef(lines);
	const wakeUp = useRef<() => void>(() => {});
	const rests = useRef(resting);
	useEffect(() => {
		current.current = lines;
		rests.current = resting;
		wakeUp.current();
	}, [lines, resting]);
	useEffect(() => {
		const element = canvas.current;
		const gl = element?.getContext("webgl2", { premultipliedAlpha: true });
		if (!element || !gl) return;
		const program = programOf(gl);
		if (!program) return;
		const at = {
			pos: gl.getAttribLocation(program, "aPos"),
			along: gl.getAttribLocation(program, "aAlong"),
			across: gl.getAttribLocation(program, "aAcross"),
			view: gl.getUniformLocation(program, "uView"),
			size: gl.getUniformLocation(program, "uSize"),
			color: gl.getUniformLocation(program, "uColor"),
			phase: gl.getUniformLocation(program, "uPhase"),
			step: gl.getUniformLocation(program, "uStep"),
			depth: gl.getUniformLocation(program, "uDepth"),
			gap: gl.getUniformLocation(program, "uGap"),
		};
		gl.useProgram(program);
		gl.clearColor(0, 0, 0, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.uniform1f(at.step, MARCH.step);
		gl.uniform1f(at.depth, METRO.line * 0.45);
		gl.uniform1f(at.gap, Math.max(2.5, METRO.line * 0.3));
		const shapeOf = (buffer: WebGLBuffer): WebGLVertexArrayObject | null => {
			const shape = gl.createVertexArray();
			if (!shape) return null;
			gl.bindVertexArray(shape);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(at.pos);
			gl.vertexAttribPointer(at.pos, 2, gl.FLOAT, false, 16, 0);
			gl.enableVertexAttribArray(at.along);
			gl.vertexAttribPointer(at.along, 1, gl.FLOAT, false, 16, 8);
			gl.enableVertexAttribArray(at.across);
			gl.vertexAttribPointer(at.across, 1, gl.FLOAT, false, 16, 12);
			return shape;
		};
		const drawn = new Map<string, Drawn>();
		const colors = new ColorCache(element);
		let frame = 0;
		let visible = true;
		let last = performance.now();
		let width = 0;
		let height = 0;
		const resize = () => {
			const ratio = window.devicePixelRatio || 1;
			width = element.clientWidth;
			height = element.clientHeight;
			element.width = Math.round(width * ratio);
			element.height = Math.round(height * ratio);
		};
		const observer = new ResizeObserver(() => {
			resize();
			wake();
		});
		observer.observe(element);
		resize();
		const theme = new MutationObserver(() => {
			colors.clear();
			wake();
		});
		theme.observe(document.documentElement, { attributes: true });
		const seen = new IntersectionObserver(([entry]) => {
			visible = entry?.isIntersecting ?? true;
			wake();
		});
		seen.observe(element);
		const moved = store.subscribe((state, before) => {
			if (state.transform !== before.transform) wake();
		});

		const draw = (now: number): boolean => {
			const dt = Math.min(100, now - last);
			last = now;
			const [x, y, zoom] = store.getState().transform;
			gl.viewport(0, 0, element.width, element.height);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.uniform3f(at.view, x, y, zoom);
			gl.uniform2f(at.size, width, height);
			const shown = new Set<string>();
			let settling = false;
			for (const line of current.current) {
				shown.add(line.id);
				let entry = drawn.get(line.id);
				if (!entry || entry.strip !== line.strip) {
					const buffer = entry?.buffer ?? gl.createBuffer();
					if (!buffer) continue;
					const shape = entry?.shape ?? shapeOf(buffer);
					if (!shape) {
						gl.deleteBuffer(buffer);
						continue;
					}
					gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
					gl.bufferData(gl.ARRAY_BUFFER, line.strip, gl.STATIC_DRAW);
					entry = {
						buffer,
						shape,
						count: line.strip.length / 4,
						phase: entry?.phase ?? 0,
						alpha: entry?.alpha ?? line.alpha,
						strip: line.strip,
					};
					drawn.set(line.id, entry);
				}
				if (!still) entry.phase += (dt / 1000 / MARCH.calmSeconds) * line.rate;
				entry.alpha += (line.alpha - entry.alpha) * Math.min(1, dt / 120);
				if (Math.abs(line.alpha - entry.alpha) > 0.002) settling = true;
				const [r, g, b] = colors.of(line.color);
				gl.uniform4f(at.color, r, g, b, entry.alpha);
				gl.uniform1f(at.phase, entry.phase);
				gl.bindVertexArray(entry.shape);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, entry.count);
			}
			for (const [id, entry] of drawn)
				if (!shown.has(id)) {
					gl.deleteVertexArray(entry.shape);
					gl.deleteBuffer(entry.buffer);
					drawn.delete(id);
				}
			return settling;
		};

		const loop = (now: number) => {
			frame = 0;
			if (draw(now) || !(still || rests.current)) wake();
		};
		function wake() {
			if (frame !== 0 || !visible) return;
			frame = requestAnimationFrame(loop);
		}
		wakeUp.current = wake;
		wake();
		return () => {
			cancelAnimationFrame(frame);
			wakeUp.current = () => {};
			moved();
			seen.disconnect();
			observer.disconnect();
			theme.disconnect();
			for (const entry of drawn.values()) {
				gl.deleteVertexArray(entry.shape);
				gl.deleteBuffer(entry.buffer);
			}
			gl.deleteProgram(program);
		};
	}, [store, still]);
	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0">
			<canvas ref={canvas} className="block size-full" />
		</div>
	);
}

function programOf(gl: WebGL2RenderingContext): WebGLProgram | null {
	const program = gl.createProgram();
	const shaders = [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const;
	for (const [kind, source] of shaders) {
		const shader = gl.createShader(kind);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			console.error(gl.getShaderInfoLog(shader));
			return null;
		}
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

class ColorCache {
	readonly #known = new Map<string, [number, number, number]>();
	readonly #probe: HTMLElement;
	readonly #paint: CanvasRenderingContext2D | null;

	constructor(near: HTMLElement) {
		this.#probe = near;
		const pixel = document.createElement("canvas");
		pixel.width = 1;
		pixel.height = 1;
		this.#paint = pixel.getContext("2d", { willReadFrequently: true });
	}

	clear() {
		this.#known.clear();
	}

	of(css: string): [number, number, number] {
		const known = this.#known.get(css);
		if (known) return known;
		const before = this.#probe.style.color;
		this.#probe.style.color = css;
		const resolved = getComputedStyle(this.#probe).color;
		this.#probe.style.color = before;
		let rgb: [number, number, number] = [0.5, 0.5, 0.5];
		if (this.#paint) {
			this.#paint.clearRect(0, 0, 1, 1);
			this.#paint.fillStyle = resolved;
			this.#paint.fillRect(0, 0, 1, 1);
			const [r = 0, g = 0, b = 0] = this.#paint.getImageData(0, 0, 1, 1).data;
			rgb = [r / 255, g / 255, b / 255];
		}
		this.#known.set(css, rgb);
		return rgb;
	}
}
