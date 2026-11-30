import { useQuery } from "@tanstack/react-query";
import { ollamaQueries } from "../queries";

export const SHORTLIST: readonly { name: string; about: string }[] = [
	{ name: "qwen3-embedding:0.6b", about: "Default. Reads many languages." },
	{ name: "embeddinggemma", about: "Small. Reads many languages." },
	{ name: "bge-m3", about: "Reads many languages. Larger." },
	{ name: "nomic-embed-text", about: "English. Small and fast." },
];

const DOWNLOAD_POLL = 1500;
const STATUS_POLL = 15_000;

export function ollamaModes(host: boolean) {
	return [
		{
			value: "auto",
			label: host ? "Start Ollama on this Host" : "Use Ollama when it runs",
		},
		{ value: "on", label: "Start Ollama with Night Shift" },
		{ value: "off", label: "Off: find by words only" },
	] as const;
}

export function useOllamaStatus() {
	return useQuery({
		...ollamaQueries.status(),
		refetchInterval: (query) =>
			query.state.data?.download?.running ? DOWNLOAD_POLL : STATUS_POLL,
	});
}
