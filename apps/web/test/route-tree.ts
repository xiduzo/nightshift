import { existsSync } from "node:fs";
import { Generator, getConfig } from "@tanstack/router-generator";

const root = new URL("..", import.meta.url).pathname;
const config = getConfig(
	{
		target: "react",
		routesDirectory: "./src/routes",
		generatedRouteTree: "./src/routeTree.gen.ts",
	},
	root,
);

if (!existsSync(config.generatedRouteTree)) {
	await new Generator({ config, root }).run();
}
