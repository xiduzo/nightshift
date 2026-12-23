import type * as React from "react";
import type { GrammarState, HighlighterCore } from "shiki/core";
import { JSONATA_GRAMMAR } from "./jsonata-grammar";

const languages = {
	bash: () => import("shiki/langs/shellscript.mjs"),
	css: () => import("shiki/langs/css.mjs"),
	diff: () => import("shiki/langs/diff.mjs"),
	html: () => import("shiki/langs/html.mjs"),
	java: () => import("shiki/langs/java.mjs"),
	javascript: () => import("shiki/langs/javascript.mjs"),
	json: () => import("shiki/langs/json.mjs"),
	jsonata: async () => JSONATA_GRAMMAR,
	jsx: () => import("shiki/langs/jsx.mjs"),
	kotlin: () => import("shiki/langs/kotlin.mjs"),
	markdown: () => import("shiki/langs/markdown.mjs"),
	python: () => import("shiki/langs/python.mjs"),
	sql: () => import("shiki/langs/sql.mjs"),
	tsx: () => import("shiki/langs/tsx.mjs"),
	typescript: () => import("shiki/langs/typescript.mjs"),
	yaml: () => import("shiki/langs/yaml.mjs"),
};

const aliases: Record<string, keyof typeof languages> = {
	cjs: "javascript",
	js: "javascript",
	kt: "kotlin",
	kts: "kotlin",
	md: "markdown",
	mjs: "javascript",
	mts: "typescript",
	py: "python",
	sh: "bash",
	shell: "bash",
	shellscript: "bash",
	ts: "typescript",
	yml: "yaml",
	zsh: "bash",
};

let highlighter: Promise<HighlighterCore> | undefined;

function getHighlighter() {
	if (!highlighter) {
		const themes = [
			import("shiki/themes/github-light.mjs"),
			import("shiki/themes/github-dark.mjs"),
		];
		highlighter = Promise.all([
			import("shiki/core"),
			import("shiki/engine/javascript"),
		]).then(([core, engine]) =>
			core.createHighlighterCore({
				themes,
				langs: [],
				engine: engine.createJavaScriptRegexEngine({ forgiving: true }),
			}),
		);
	}

	return highlighter;
}

function getLanguage(language: string) {
	const name = language.toLowerCase();

	if (name === "ansi") {
		return name;
	}

	if (name in languages) {
		return name as keyof typeof languages;
	}

	return aliases[name] ?? null;
}

export async function loadHighlighter(language: string) {
	const lang = getLanguage(language);

	if (!lang) {
		return null;
	}

	const shiki = await getHighlighter();

	if (lang !== "ansi" && !shiki.getLoadedLanguages().includes(lang)) {
		await shiki.loadLanguage(languages[lang]);
	}

	return {
		epoch() {
			return shiki.getLoadedLanguages().length;
		},
		split(code: string) {
			return code.split(lang === "ansi" ? "\n" : /\r?\n/);
		},
		join(rows: readonly string[]) {
			return rows
				.map((row, index) =>
					index === rows.length - 1
						? row
						: lang !== "ansi" && row.endsWith("\r")
							? `${row}\r\n`
							: `${row}\n`,
				)
				.join("");
		},
		highlight(code: string, state?: GrammarState) {
			const tokenize = (text: string) =>
				shiki.codeToTokens(text, {
					lang,
					themes: { light: "github-light", dark: "github-dark" },
					defaultColor: false,
					grammarState: state,
				}).tokens;

			const tokens =
				lang === "ansi"
					? code.split("\n").flatMap((line) => tokenize(line))
					: tokenize(code);

			return {
				lines: tokens.map((line) =>
					line.map((token, index) => (
						<span
							key={index}
							style={token.htmlStyle as React.CSSProperties}
							className="text-(--shiki-light) dark:text-(--shiki-dark)"
						>
							{token.content}
						</span>
					)),
				),
				state: shiki.getLastGrammarState(tokens),
			};
		},
	};
}
