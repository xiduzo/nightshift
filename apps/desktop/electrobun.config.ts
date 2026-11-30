import { dirname, join } from "node:path";

import type { ElectrobunConfig } from "electrobun";

import { UPDATE_FEEDS } from "./src/features/updates/update-feeds";

const webBuildDir = "../web/dist/client";

function libsqlNativePackage(): string {
	const target = {
		darwin: `darwin-${process.arch}`,
		linux: `linux-${process.arch}-gnu`,
		win32: `win32-${process.arch}-msvc`,
	}[process.platform as "darwin" | "linux" | "win32"];
	const libsql = Bun.resolveSync(
		"libsql/package.json",
		join(import.meta.dir, "../../packages/db"),
	);
	return dirname(
		Bun.resolveSync(`@libsql/${target}/package.json`, dirname(libsql)),
	);
}
const libsqlNative = libsqlNativePackage();

async function bundleWatchdogWorker(): Promise<string> {
	const outdir = join(import.meta.dir, "node_modules/.cache/watchdog");
	const result = await Bun.build({
		entrypoints: [
			join(import.meta.dir, "src/features/watchdog/watchdog-worker.ts"),
		],
		outdir,
		naming: "[name].ts",
		target: "bun",
	});
	if (!result.success) {
		throw new AggregateError(
			result.logs,
			"The watchdog worker did not bundle.",
		);
	}
	return join(outdir, "watchdog-worker.ts");
}
const watchdogWorker = await bundleWatchdogWorker();

const version = process.env.NIGHTSHIFT_VERSION || "0.1.0";
const feed =
	process.env.NIGHTSHIFT_UPDATE_FEED === "nightly" ? "nightly" : "stable";
const codesign = Boolean(process.env.ELECTROBUN_DEVELOPER_ID);
const notarize =
	codesign &&
	Boolean(process.env.ELECTROBUN_APPLEID || process.env.ELECTROBUN_APPLEAPIKEY);

export default {
	app: {
		name: "Night Shift",
		identifier: "dev.bettertstack.nightshift.desktop",
		version,
	},
	runtime: {
		exitOnLastWindowClosed: false,
	},
	build: {
		mainProcess: "bun",
		bun: {
			entrypoint: "src/bun/index.ts",
			external: ["@tanstack/ai-persistence"],
		},
		copy: {
			[webBuildDir]: "views/mainview",
			"../../packages/db/src/migrate/migrations": "bun/migrations",
			[watchdogWorker]: "bun/watchdog-worker.ts",
			[libsqlNative]: `bun/node_modules/@libsql/${libsqlNative.split("/").pop()}`,
			"assets/moon": "views/moon",
		},
		watch: ["src/features/watchdog"],
		watchIgnore: [`${webBuildDir}/**`],
		mac: {
			codesign,
			notarize,
			icons: "assets/icon.iconset",
			bundleCEF: true,
			defaultRenderer: "cef",
		},
		linux: {
			icon: "assets/icon.png",
			bundleCEF: true,
			defaultRenderer: "cef",
		},
		win: {
			icon: "assets/icon.png",
			bundleCEF: true,
			defaultRenderer: "cef",
		},
	},
	scripts: {
		postWrap: "scripts/sign-ad-hoc.ts",
	},
	release: {
		baseUrl: UPDATE_FEEDS[feed],
		generatePatch: Boolean(process.env.NIGHTSHIFT_VERSION),
	},
} satisfies ElectrobunConfig;
