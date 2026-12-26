const { readFileSync } = require("node:fs");

const ICONS = "lucide-react-native";
const DATES = "date-fns";

function iconFiles() {
	const barrel = readFileSync(
		require
			.resolve(ICONS)
			.replace(/cjs(.)lucide-react-native\.js$/, (_, sep) =>
				["esm", "lucide-react-native.mjs"].join(sep),
			),
		"utf8",
	);
	const files = new Map();
	for (const [, names, file] of barrel.matchAll(
		/export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.mjs'/g,
	)) {
		for (const [, name] of names.matchAll(/default as (\w+)/g)) {
			files.set(name, file);
		}
	}
	return files;
}

const directImports = ({ types: t }) => {
	let icons;
	const direct = {
		[ICONS]: (name) => {
			icons ??= iconFiles();
			const file = icons.get(name);
			return file && { from: `${ICONS}/icons/${file}`, name: "default" };
		},
		[DATES]: (name) => ({ from: `${DATES}/${name}`, name }),
	};
	return {
		name: "direct-imports",
		visitor: {
			ImportDeclaration(path) {
				const { node } = path;
				const target = direct[node.source.value];
				if (!target || node.importKind === "type") return;
				const values = node.specifiers.filter((s) => s.importKind !== "type");
				const typesOnly = node.specifiers.filter(
					(s) => s.importKind === "type",
				);
				const own = values.map((specifier) => {
					const found =
						t.isImportSpecifier(specifier) && target(specifier.imported.name);
					if (!found) {
						throw path.buildCodeFrameError(
							`Import a named value of ${node.source.value} that has its own file. This import puts the whole package in the app.`,
						);
					}
					return t.importDeclaration(
						[t.importSpecifier(specifier.local, t.identifier(found.name))],
						t.stringLiteral(found.from),
					);
				});
				if (typesOnly.length > 0) {
					const kept = t.importDeclaration(
						typesOnly.map((s) => t.importSpecifier(s.local, s.imported)),
						t.stringLiteral(node.source.value),
					);
					kept.importKind = "type";
					own.push(kept);
				}
				for (const declaration of own) declaration.loc = node.loc;
				path.replaceWithMultiple(own);
			},
		},
	};
};

const inOrpc = (filename) =>
	filename != null && /[\\/]@orpc[\\/]/.test(filename);

module.exports = {
	presets: ["babel-preset-expo"],
	plugins: [directImports, require("@varlock/expo-integration/babel-plugin")],
	overrides: [
		{
			test: inOrpc,
			plugins: ["@babel/plugin-transform-parameters"],
		},
	],
};
