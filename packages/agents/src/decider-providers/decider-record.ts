import type { AnyEvaluateAdapter, AnyTextAdapter } from "@tanstack/ai";
import type { AddressAccess } from "./address";
import type { OllamaAddress } from "./ollama";

export type DeciderContext = {
	ollama?: () => OllamaAddress;
};

export type ReachedAddress = {
	root: string;
	headers: Record<string, string>;
};

export type DeciderAccess = {
	apiKey: string | undefined;
	address: ReachedAddress | undefined;
};

export type ValueAdapter = {
	defaultModel: string;
	models?: readonly string[];
	create: (
		model: string,
		access: DeciderAccess,
		context: DeciderContext,
	) => AnyTextAdapter | Promise<AnyTextAdapter>;
};

export type DeciderAdapter = {
	label: string;
	pkg: string;
	models: readonly string[];
	defaultModel: string;
	apiKey: string | null;
	create: (
		model: string,
		access: DeciderAccess,
		context: DeciderContext,
	) => AnyEvaluateAdapter | Promise<AnyEvaluateAdapter>;
	value?: ValueAdapter;
	pricing?: { providerId: string } | "free";
	probability?: false;
	listModels?: (context: DeciderContext) => Promise<string[]>;
	listAt?: (at: AddressAccess, context: DeciderContext) => Promise<string[]>;
	explain?: (message: string, model: string) => string | undefined;
};
