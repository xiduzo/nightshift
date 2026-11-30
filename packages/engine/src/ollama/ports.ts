export type OllamaSettingsPort = {
	current(): {
		embeddingModel: string;
		ollama: string;
		host: boolean;
	};
	view(): {
		values: {
			ollamaAddress: string;
			ollamaHeaders: Record<string, string>;
		};
		fields: { ollamaAddress: { source: string } };
	};
	onChange(listener: () => void): () => void;
};

export type OllamaSecretsPort = {
	expandEnv(
		values: Record<string, string>,
	): Promise<
		| { ok: true; env: Record<string, string>; values: string[] }
		| { ok: false; missing: string[] }
	>;
	onSecretsChange(listener: () => void): () => void;
};
