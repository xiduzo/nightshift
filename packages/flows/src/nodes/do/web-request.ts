import { z } from "zod";
import {
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	endsOnPass,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	type Position,
	takesNoValue,
} from "../definition";
import { secretNameSchema, secretNamesIn } from "../names";
import { placed, placedPlain, requestHeadersSchema } from "../profile";

export const WEB_REQUEST_METHODS = [
	"GET",
	"POST",
	"PUT",
	"PATCH",
	"DELETE",
	"HEAD",
] as const;
export type WebRequestMethod = (typeof WEB_REQUEST_METHODS)[number];

export const DEFAULT_WEB_REQUEST_MAX_BYTES = 1024 * 1024;
export const MAX_WEB_REQUEST_BYTES = 10 * 1024 * 1024;
export const DEFAULT_WEB_REQUEST_TIMEOUT_SECONDS = 30;

export const webRequestBodySchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("json"), value: z.string() }),
	z.object({
		kind: z.literal("text"),
		value: z.string(),
		contentType: z.string().trim().min(1).max(200).optional(),
	}),
	z.object({
		kind: z.literal("form"),
		fields: z.record(z.string().min(1), z.string()),
	}),
]);
export type WebRequestBody = z.infer<typeof webRequestBodySchema>;

export const webRequestNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("web-request"),
	method: z.enum(WEB_REQUEST_METHODS).default("GET"),
	url: z.string().optional(),
	urlSecret: z.string().optional(),
	query: z.record(z.string().min(1), z.string()).optional(),
	headers: requestHeadersSchema.optional(),
	body: webRequestBodySchema.optional(),
	timeoutSeconds: z.number().int().positive().max(600).optional(),
	maxBytes: z.number().int().positive().max(MAX_WEB_REQUEST_BYTES).optional(),
	output: jsonSchemaSchema.optional(),
	outputInferred: outputInferredSchema,
});
export type WebRequestNode = z.infer<typeof webRequestNodeSchema>;

export const webRequestOutputFields = [
	"outcome",
	"status",
	"headers",
	"body",
	"visit",
] as const;

export const webRequestOutcomes = ["pass", "fail"] as const;

export function webRequestSecrets(
	node: WebRequestNode,
	known: (template: string) => string | null,
): string[] {
	const urlSecret =
		node.urlSecret === undefined ? "" : (known(node.urlSecret)?.trim() ?? "");
	return [
		...(secretNameSchema.safeParse(urlSecret).success ? [urlSecret] : []),
		...ownTexts(node).flatMap(({ text }) => secretNamesIn(text)),
	];
}

function ownTexts(node: WebRequestNode): { where: string; text: string }[] {
	const body = node.body;
	return [
		...(node.url !== undefined ? [{ where: "URL", text: node.url }] : []),
		...Object.entries(node.query ?? {}).map(([name, text]) => ({
			where: `query value "${name}"`,
			text,
		})),
		...Object.entries(node.headers ?? {}).map(([name, text]) => ({
			where: `header "${name}"`,
			text,
		})),
		...(body === undefined
			? []
			: body.kind === "form"
				? Object.entries(body.fields).map(([name, text]) => ({
						where: `form field "${name}"`,
						text,
					}))
				: [{ where: "body", text: body.value }]),
	];
}

export function checkWebRequestNode(
	node: WebRequestNode,
	check: NodeCheck,
): void {
	const title = `Web request node "${node.id}"`;
	const url = node.url?.trim() ?? "";
	const urlSecret = node.urlSecret?.trim() ?? "";
	if (url === "" && urlSecret === "") {
		check.error(`${title} needs a URL, or a secret that holds one.`);
	} else if (url !== "" && urlSecret !== "") {
		check.error(
			`${title} has a URL and a secret that holds one. Keep one of them.`,
		);
	}
	if (url !== "") checkUrl(url, title, check);
	if (urlSecret !== "") {
		check.template(urlSecret, "URL secret");
		if (
			!urlSecret.includes("{{") &&
			!secretNameSchema.safeParse(urlSecret).success
		) {
			check.error(
				`${title}: "${urlSecret}" is not the name of a secret. Use letters, digits and _, for example SLACK_WEBHOOK_URL.`,
			);
		}
	}
	for (const { where, text } of ownTexts(node)) {
		check.template(text, where);
	}
	const body = node.body;
	if (body !== undefined && (node.method === "GET" || node.method === "HEAD")) {
		check.error(
			`${title} sends a body with ${node.method}. Use POST, PUT or PATCH, or remove the body.`,
		);
	}
	if (body?.kind === "json") checkJsonBody(body.value, title, check);
}

function checkUrl(url: string, title: string, check: NodeCheck): void {
	if (url.includes("{{") || url.includes("${")) {
		if (!/^(https?:\/\/|\{\{|\$\{)/i.test(url)) {
			check.error(
				`${title}: the URL must start with http:// or https://, for example https://api.example.com/items.`,
			);
		}
		return;
	}
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		check.error(
			`${title}: "${url}" is not a valid URL. Use an address such as https://api.example.com/items.`,
		);
		return;
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		check.error(
			`${title}: the URL must start with http:// or https://, for example https://api.example.com/items.`,
		);
	}
}

function checkJsonBody(value: string, title: string, check: NodeCheck): void {
	const text = value.trim();
	if (text === "" || /^\{\{[^}]*\}\}$/.test(text)) return;
	try {
		JSON.parse(text);
	} catch {
		check.error(
			`${title}: the JSON body is not valid. Check its format, and put each template in quotes: "{{plan.data.tasks}}".`,
		);
	}
}

export function webRequestNode(id: string, position: Position): WebRequestNode {
	return { id, type: "web-request", position, method: "GET", url: "" };
}

export const webRequestDefinition = {
	type: "web-request",
	label: "Web request",
	family: "do",
	standsIn: true,
	outcomes: () => webRequestOutcomes,
	outcomeColor: noOwnColors,
	outputFields: webRequestOutputFields,
	check: checkWebRequestNode,
	texts: [
		{ at: "url" },
		{ at: "urlSecret" },
		{ at: "query{}" },
		{ at: "headers{}" },
		{ at: "body.value" },
		{ at: "body.fields{}" },
	],
	plain: [...placedPlain, "body.contentType"],
	secrets: webRequestSecrets,
	endsFlow: endsOnPass,
	endedLabel: noEndedLabel,
	touchesDevice: () => true,
	typedOutputField: () => "body",
	mainOutputField: () => "body",
	newNodes: {
		"web-request": { id: "fetch", takes: "nothing", create: webRequestNode },
	},
	takeValue: takesNoValue,
	sample: {
		id: "fetch",
		type: "web-request",
		position: { x: 0, y: 0 },
		url: "https://api.example.com/items",
		query: { q: "{{topic}}" },
		// biome-ignore lint/suspicious/noTemplateCurlyInString: a secret reference, as a person writes it.
		headers: { Authorization: "Bearer ${API_TOKEN}" },
	},
} satisfies NodeDefinition<
	WebRequestNode,
	z.input<typeof webRequestNodeSchema>
>;
