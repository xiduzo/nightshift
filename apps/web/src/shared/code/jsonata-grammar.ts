import type { LanguageRegistration } from "shiki/core";

export const JSONATA_GRAMMAR: LanguageRegistration = {
	name: "jsonata",
	scopeName: "source.jsonata",
	patterns: [
		{ include: "#comment" },
		{ include: "#string" },
		{ include: "#quoted-name" },
		{ include: "#number" },
		{ include: "#constant" },
		{ include: "#keyword" },
		{ include: "#function-call" },
		{ include: "#variable" },
		{ include: "#operator" },
		{ include: "#name" },
	],
	repository: {
		comment: {
			name: "comment.block.jsonata",
			begin: "/\\*",
			end: "\\*/",
		},
		string: {
			patterns: [
				{
					name: "string.quoted.double.jsonata",
					begin: '"',
					end: '"',
					patterns: [
						{ name: "constant.character.escape.jsonata", match: "\\\\." },
					],
				},
				{
					name: "string.quoted.single.jsonata",
					begin: "'",
					end: "'",
					patterns: [
						{ name: "constant.character.escape.jsonata", match: "\\\\." },
					],
				},
			],
		},
		"quoted-name": {
			name: "variable.other.property.jsonata",
			match: "`[^`]*`",
		},
		number: {
			name: "constant.numeric.jsonata",
			match: "(?<![\\w$])-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b",
		},
		constant: {
			name: "constant.language.jsonata",
			match: "\\b(?:true|false|null)\\b",
		},
		keyword: {
			patterns: [
				{
					name: "keyword.operator.logical.jsonata",
					match: "\\b(?:and|or|in)\\b",
				},
				{
					name: "storage.type.function.jsonata",
					match: "\\bfunction\\b|λ",
				},
			],
		},
		"function-call": {
			name: "entity.name.function.jsonata",
			match: "\\$[A-Za-z_]\\w*(?=\\s*\\()",
		},
		variable: {
			name: "variable.other.jsonata",
			match: "\\$[A-Za-z_]\\w*|\\$\\$?",
		},
		operator: {
			name: "keyword.operator.jsonata",
			match: ":=|~>|!=|<=|>=|\\?\\?|\\?:|\\.\\.|[-+*/%=<>&|?:@#^!]",
		},
		name: {
			name: "variable.other.property.jsonata",
			match: "[A-Za-z_]\\w*",
		},
	},
};
