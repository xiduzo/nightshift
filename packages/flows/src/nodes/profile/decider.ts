import { z } from "zod";
import type { NodeCheck } from "../base";
import { secretNameSchema } from "../names";
import type { ProfileRef } from "./device";

export const deciderNameSchema = z.enum([
	"typesafe",
	"openrouter",
	"openai",
	"ollaya",
	"ollama",
	"openjev",
	"compatible",
]);
export type DeciderName = z.infer<typeof deciderNameSchema>;

const DECIDER_ADDRESS: Record<DeciderName, "required" | "optional" | null> = {
	typesafe: null,
	openrouter: null,
	openai: "optional",
	ollaya: null,
	ollama: "optional",
	openjev: "required",
	compatible: "required",
};

export function deciderAddress(
	name: DeciderName,
): "required" | "optional" | null {
	return DECIDER_ADDRESS[name];
}

export function deciderMeasuresProbability(name: DeciderName): boolean {
	return name !== "ollama" && name !== "compatible";
}

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

export const requestHeadersSchema = z
	.record(
		z.string().regex(HEADER_NAME, "Use a header name such as Authorization."),
		z.string(),
	)
	.refine((headers) => Object.keys(headers).length <= 32, {
		message: "Use at most 32 headers.",
	});

function isServerUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (
			(url.protocol === "http:" || url.protocol === "https:") &&
			url.search === "" &&
			url.hash === ""
		);
	} catch {
		return false;
	}
}

export const modelAddressSchema = z.object({
	baseUrl: z
		.string()
		.trim()
		.refine(
			isServerUrl,
			"Use an http:// or https:// address, such as http://127.0.0.1:8080.",
		),
	apiKey: secretNameSchema.optional(),
	headers: z
		.record(
			z.string().regex(HEADER_NAME, "Use a header name such as X-Api-Key."),
			z.string().trim().min(1, "A header needs a value.").max(4000),
		)
		.refine((headers) => Object.keys(headers).length <= 32, {
			message: "Use at most 32 headers.",
		})
		.optional(),
});
export type ModelAddress = z.infer<typeof modelAddressSchema>;

export const modelAddressPlain: readonly string[] = [
	"address.baseUrl",
	"address.headers{}",
];

export function addressRoot(address: Pick<ModelAddress, "baseUrl">): string {
	return address.baseUrl.replace(/\/+$/, "").replace(/\/v1$/, "");
}

export function checkModelAddress(
	node: {
		id: string;
		by: string;
		decider?: DeciderName;
		profile?: ProfileRef;
		address?: ModelAddress;
	},
	title: "Decision" | "Value",
	check: NodeCheck,
): void {
	if (node.address !== undefined) {
		check.error(
			`${title} node "${node.id}" sets an address. Put the address on a Model Profile, and pick that profile.`,
		);
		return;
	}
	if (
		node.by === "model" &&
		node.profile === undefined &&
		node.decider !== undefined &&
		deciderAddress(node.decider) === "required"
	) {
		check.error(
			`${title} node "${node.id}" uses the decider "${node.decider}", which needs an address. Pick a Model Profile on ${node.decider} that has one.`,
		);
	}
}
