import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

export type WebFiles = {
	file(path: string): Blob | null;
};

export function embeddedWeb(files: Record<string, string>): WebFiles {
	return {
		file: (path) => (files[path] ? Bun.file(files[path]) : null),
	};
}

export function directoryWeb(dir: string): WebFiles {
	const root = resolve(dir);
	return {
		file(path) {
			const full = resolve(join(root, path));
			if (full !== root && !full.startsWith(root + sep)) return null;
			return existsSync(full) && statSync(full).isFile()
				? Bun.file(full)
				: null;
		},
	};
}

export const DAEMON_META =
	'<meta name="nightshift-daemon" content="same-origin"/>';

const DAEMON_PATHS = [
	"/rpc",
	"/api",
	"/sync",
	"/health",
	"/mcp",
	"/.well-known",
];

export function webHandler(
	files: WebFiles,
): (request: Request) => Promise<Response | null> {
	const prepared = new Map<
		string,
		{ version: string; file: Promise<Prepared> }
	>();
	function prepare(path: string, file: Blob): Promise<Prepared> {
		const version = `${file.size}:${(file as Partial<File>).lastModified ?? 0}`;
		const known = prepared.get(path);
		if (known?.version === version) return known.file;
		const ready = prepareFile(path, file);
		prepared.set(path, { version, file: ready });
		ready.catch(() => {
			if (prepared.get(path)?.file === ready) prepared.delete(path);
		});
		return ready;
	}
	async function respond(path: string, file: Blob, request: Request) {
		return answer(path, await prepare(path, file), request);
	}
	return async (request) => {
		if (request.method !== "GET" && request.method !== "HEAD") return null;
		let path: string;
		try {
			path = decodeURIComponent(new URL(request.url).pathname);
		} catch {
			return null;
		}
		if (path.includes("\0") || path.split("/").includes("..")) return null;
		if (DAEMON_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
			return null;
		}
		const page = (request.headers.get("accept") ?? "").includes("text/html");
		if (path === "/" && !page) return null;

		const candidates = path.endsWith("/")
			? [`${path}index.html`]
			: [path, `${path}/index.html`];
		for (const candidate of candidates) {
			const file = files.file(candidate);
			if (file) return respond(candidate, file, request);
		}
		if (page && extname(path) === "") {
			for (const shell of [...shellsOf(path), "/index.html"]) {
				const file = files.file(shell);
				if (file) return respond(shell, file, request);
			}
		}
		return null;
	};
}

const MOST_SEGMENTS_OF_A_SHELL = 6;

const countOnes = (mask: number) => mask.toString(2).replaceAll("0", "").length;

function shellsOf(path: string): string[] {
	const segments = path.split("/").filter(Boolean);
	if (segments.length > MOST_SEGMENTS_OF_A_SHELL) return [];
	const masks = Array.from(
		{ length: 2 ** segments.length - 1 },
		(_, i) => i + 1,
	);
	masks.sort((a, b) => countOnes(a) - countOnes(b) || a - b);
	return masks.map(
		(mask) =>
			`/${segments.map((segment, i) => (mask & (1 << i) ? "_" : segment)).join("/")}/index.html`,
	);
}

type Prepared = {
	type: string;
	body: Uint8Array<ArrayBuffer>;
	br: Uint8Array<ArrayBuffer> | null;
	gzip: Uint8Array<ArrayBuffer> | null;
	etag: string;
};

const COMPRESSIBLE =
	/\.(?:html|js|mjs|css|svg|json|txt|xml|map|webmanifest|wasm)$/;

const COMPRESS_FROM_BYTES = 1024;

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

async function prepareFile(path: string, file: Blob): Promise<Prepared> {
	const html = path.endsWith(".html");
	const body = html
		? new TextEncoder().encode(
				(await file.text()).replace("<head>", `<head>${DAEMON_META}`),
			)
		: new Uint8Array(await file.arrayBuffer());
	const compress =
		COMPRESSIBLE.test(path) && body.byteLength >= COMPRESS_FROM_BYTES;
	const [br, gz] = compress
		? await Promise.all([
				brotliAsync(body, {
					params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
				}),
				gzipAsync(body, { level: 9 }),
			])
		: [null, null];
	return {
		type: html
			? "text/html; charset=utf-8"
			: file.type || "application/octet-stream",
		body,
		br: br && new Uint8Array(br),
		gzip: gz && new Uint8Array(gz),
		etag: `"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`,
	};
}

function answer(path: string, file: Prepared, request: Request): Response {
	const immutable = path.startsWith("/assets/");
	const headers = new Headers({
		"content-type": file.type,
		"cache-control": immutable
			? "public, max-age=31536000, immutable"
			: "no-cache",
	});
	if (!immutable) headers.set("etag", file.etag);
	if (file.br || file.gzip) headers.set("vary", "Accept-Encoding");
	if (!immutable && request.headers.get("if-none-match") === file.etag) {
		return new Response(null, { status: 304, headers });
	}
	const accepts = request.headers.get("accept-encoding") ?? "";
	const encoded =
		file.br && /\bbr\b/.test(accepts)
			? { encoding: "br", body: file.br }
			: file.gzip && /\bgzip\b/.test(accepts)
				? { encoding: "gzip", body: file.gzip }
				: null;
	if (encoded) headers.set("content-encoding", encoded.encoding);
	const body = encoded?.body ?? file.body;
	return new Response(request.method === "HEAD" ? null : body, { headers });
}
