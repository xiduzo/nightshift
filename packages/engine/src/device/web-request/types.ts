import type { JsonValue, WebRequestMethod } from "@nightshift/flows";
import type { StepRun } from "../../contract";

export type RequestPart =
	| { text: string }
	| { secret: string; escape?: "json" };

export type RequestText = readonly RequestPart[];

export type RequestField = { name: string; value: RequestText };

export type WebRequestInput = {
	method: WebRequestMethod;
	url: RequestText;
	query?: readonly RequestField[];
	headers?: readonly RequestField[];
	body?:
		| { kind: "text"; contentType: string; text: RequestText }
		| { kind: "form"; fields: readonly RequestField[] };
	timeoutMs: number;
	maxBytes: number;
	run?: StepRun;
	signal: AbortSignal;
};

export type WebResponse = {
	status: number;
	statusText: string;
	headers: Record<string, string>;
	body: JsonValue;
	bytes: number;
};

export type WebRequestResult =
	| { kind: "refused"; message: string }
	| { kind: "answered"; response: WebResponse }
	| { kind: "failed"; message: string; network: boolean };
