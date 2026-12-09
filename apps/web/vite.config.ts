import { globSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { varlockVitePlugin } from "@varlock/vite-integration";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function shellsOfParamRoutes() {
	const paths = globSync("src/routes/**/*.tsx", { cwd: import.meta.dirname })
		.filter((file) => file.includes("$"))
		.map((file) =>
			file
				.replace(/^src\/routes|\.tsx$/g, "")
				.replace(/\/index$/, "")
				.replace(/\$[^/]+/g, "_"),
		);
	return [...new Set(paths)].map((path) => ({ path }));
}

export default defineConfig({
	server: {
		port: 3001,
	},
	preview: {
		host: "127.0.0.1",
	},
	resolve: {
		tsconfigPaths: true,
	},
	plugins: [
		varlockVitePlugin({ ssrInjectMode: "auto-load" }),
		tailwindcss(),
		tanstackStart({
			prerender: {
				enabled: true,
			},
			pages: shellsOfParamRoutes(),
		}),
		viteReact(),
	],
});
