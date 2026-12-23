import type { GrammarState } from "shiki/core";

type Scopes = {
	scopeName?: unknown;
	tokenAttributes?: unknown;
	parent?: Scopes | null;
};

type Frame = {
	ruleId?: unknown;
	endRule?: unknown;
	beginRuleCapturedEOL?: unknown;
	nameScopesList?: Scopes | null;
	contentNameScopesList?: Scopes | null;
	parent?: Frame | null;
};

function sameScopes(
	a: Scopes | null | undefined,
	b: Scopes | null | undefined,
) {
	let left = a ?? null;
	let right = b ?? null;

	while (left !== right) {
		if (
			!left ||
			!right ||
			typeof left.scopeName !== "string" ||
			typeof left.tokenAttributes !== "number" ||
			left.scopeName !== right.scopeName ||
			left.tokenAttributes !== right.tokenAttributes
		) {
			return false;
		}

		left = left.parent ?? null;
		right = right.parent ?? null;
	}

	return true;
}

function sameFrames(a: Frame | undefined, b: Frame | undefined) {
	let left = a ?? null;
	let right = b ?? null;

	while (left !== right) {
		if (
			!left ||
			!right ||
			typeof left.ruleId !== "number" ||
			typeof left.beginRuleCapturedEOL !== "boolean" ||
			left.ruleId !== right.ruleId ||
			left.endRule !== right.endRule ||
			left.beginRuleCapturedEOL !== right.beginRuleCapturedEOL ||
			!sameScopes(left.nameScopesList, right.nameScopesList) ||
			!sameScopes(left.contentNameScopesList, right.contentNameScopesList)
		) {
			return false;
		}

		left = left.parent ?? null;
		right = right.parent ?? null;
	}

	return true;
}

export function sameGrammarState(
	a: GrammarState | undefined,
	b: GrammarState | undefined,
) {
	if (a === b) {
		return true;
	}

	if (!a || !b || a.lang !== b.lang || a.themes.length !== b.themes.length) {
		return false;
	}

	return a.themes.every((theme) => {
		const left = a.getInternalStack(theme);
		const right = b.getInternalStack(theme);

		return (
			left !== undefined &&
			right !== undefined &&
			left.equals(right) &&
			sameFrames(left as Frame, right as Frame)
		);
	});
}
