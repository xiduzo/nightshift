import { rulePath } from "@nightshift/flows";
import {
	completeTemplate,
	matchVariables,
	type OpenTemplate,
	openTemplate,
	type TemplateVariable,
	type VariableGroup,
} from "./flow-draft";

export type Completer = {
	find: (text: string, cursor: number) => OpenTemplate | null;
	match: (query: string) => VariableGroup[];
	complete: (
		text: string,
		cursor: number,
		open: OpenTemplate,
		pick: TemplateVariable,
	) => { text: string; cursor: number };
};

export function templateCompleter(groups: readonly VariableGroup[]): Completer {
	return {
		find: openTemplate,
		match: (query) => matchVariables(groups, query),
		complete: completeTemplate,
	};
}

const RULE_FUNCTIONS: readonly [string, string][] = [
	["count", "Counts the items of a list."],
	["exists", "True when the value is there."],
	["not", "Turns true into false, and false into true."],
	["boolean", "Turns a value into true or false."],
	["length", "Counts the characters of a text."],
	["contains", "True when a text holds another text or a pattern."],
	["match", "Finds a pattern in a text."],
	["lowercase", "Writes a text in small letters."],
	["uppercase", "Writes a text in capital letters."],
	["trim", "Removes spaces at the start and the end of a text."],
	["substring", "Takes a part of a text."],
	["substringBefore", "Takes the text before a mark."],
	["substringAfter", "Takes the text after a mark."],
	["split", "Splits a text into a list."],
	["join", "Joins a list into one text."],
	["replace", "Replaces a text or a pattern in a text."],
	["string", "Turns a value into text."],
	["number", "Turns a value into a number."],
	["sum", "Adds the numbers of a list."],
	["max", "Gives the largest number of a list."],
	["min", "Gives the smallest number of a list."],
	["average", "Gives the average of a list of numbers."],
	["round", "Rounds a number."],
	["abs", "Gives a number without its sign."],
	["keys", "Lists the keys of an object."],
	["lookup", "Reads the value of a key."],
	["filter", "Keeps the items that pass a test."],
	["map", "Changes each item of a list."],
	["sort", "Sorts a list."],
	["distinct", "Removes the items that repeat."],
	["append", "Joins two lists."],
	["type", "Names the type of a value."],
	["now", "Gives the time now."],
	["toMillis", "Turns a time into milliseconds."],
	["millis", "Gives the time now in milliseconds."],
];

const RULE_FUNCTION_GROUP: VariableGroup = {
	scope: "functions",
	variables: RULE_FUNCTIONS.map(([name, description]) => ({
		text: `$${name}()`,
		label: `$${name}`,
		json: false,
		description,
	})),
};

export function openRule(text: string, cursor: number) {
	const before = text.slice(0, cursor);
	if (inQuotes(before)) return null;
	const match = /(?<![\w$`])(?:\$?[A-Za-z_][\w.]*|\$)$/.exec(before);
	return match ? { start: match.index, query: match[0] } : null;
}

function inQuotes(text: string): boolean {
	let quote: string | null = null;
	for (let at = 0; at < text.length; at++) {
		const char = text[at];
		if (quote !== null && char === "\\") at++;
		else if (quote === null && (char === '"' || char === "'" || char === "`"))
			quote = char;
		else if (char === quote) quote = null;
	}
	return quote !== null;
}

export function ruleGroups(groups: readonly VariableGroup[]): VariableGroup[] {
	return groups.map(({ scope, variables }) => ({
		scope,
		variables: variables.map((variable) => ({
			...variable,
			text: rulePath(variable.text.slice(2, -2)),
		})),
	}));
}

export function ruleCompleter(groups: readonly VariableGroup[]): Completer {
	const all = [...ruleGroups(groups), RULE_FUNCTION_GROUP];
	return {
		find: openRule,
		match: (query) => {
			const needle = query.toLowerCase();
			return all
				.map(({ scope, variables }) => ({
					scope,
					variables: variables.filter((variable) => {
						const text = variable.text.toLowerCase();
						return text !== needle && text.includes(needle);
					}),
				}))
				.filter((group) => group.variables.length > 0);
		},
		complete: (text, cursor, open, pick) => {
			const rest = /^[\w.]*/.exec(text.slice(cursor))?.[0] ?? "";
			const after = text.slice(cursor + rest.length);
			const call = pick.text.endsWith("()");
			const word =
				call && after.startsWith("(") ? pick.text.slice(0, -2) : pick.text;
			const at = open.start + word.length;
			return {
				text: text.slice(0, open.start) + word + after,
				cursor: call ? (word === pick.text ? at - 1 : at + 1) : at,
			};
		},
	};
}
