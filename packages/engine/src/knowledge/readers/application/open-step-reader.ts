import type { KnowledgeDocuments } from "../../sync";
import { type ReaderSecret, readerOf } from "../domain/reader-choice";
import {
	isPageAddress,
	mapLimit,
	NOT_A_PAGE,
	pageFile,
	type StepRead,
} from "../domain/step-reads";
import type { ReaderServices, ReadMarks } from "./ports";

export type OpenStepReaderPorts = {
	documents: Pick<KnowledgeDocuments, "open">;
	services: Pick<ReaderServices, "local" | "service">;
	marks: ReadMarks;
	now: () => number;
};

export type OpenStepReader = { projectId: string; secret: ReaderSecret };

export type StepReader = {
	read(
		url: string,
		options: { fresh: boolean; signal: AbortSignal },
	): Promise<StepRead>;
	links(url: string): Promise<string[]>;
	map(
		start: string,
		options: { limit: string | null; signal: AbortSignal },
	): Promise<string[] | null>;
	close(): Promise<void>;
};

export const openStepReader =
	(ports: OpenStepReaderPorts) =>
	async ({ projectId, secret }: OpenStepReader): Promise<StepReader> => {
		const { marks } = ports;
		const reader = await readerOf(
			(await ports.documents.open(projectId)).reader(),
			secret,
			ports.services,
		);
		const links = new Map<string, string[]>();
		return {
			async read(url, { fresh, signal }) {
				if (!isPageAddress(url)) return { kind: "refused", reason: NOT_A_PAGE };
				const before = fresh
					? undefined
					: (await marks.get(projectId, reader.kind, url))?.mark;
				const read = await reader.read(url, {
					...(before ? { before } : {}),
					signal,
				});
				switch (read.status) {
					case "read":
						links.set(url, read.links);
						await marks.set(projectId, reader.kind, url, read);
						return {
							kind: "answer",
							status: "read",
							body: pageFile(url, read, ports.now()),
						};
					case "unchanged": {
						const kept = await marks.get(projectId, reader.kind, url);
						await marks.set(projectId, reader.kind, url, {
							mark: read.mark,
							links: kept?.links ?? [],
						});
						return { kind: "answer", status: "unchanged", body: "" };
					}
					default:
						return { kind: "answer", status: read.status, body: read.reason };
				}
			},
			async links(url) {
				return (
					links.get(url) ??
					(await marks.get(projectId, reader.kind, url))?.links ??
					[]
				);
			},
			async map(start, { limit, signal }) {
				if (!reader.map || !isPageAddress(start)) return null;
				return reader.map(start, { limit: mapLimit(limit), signal });
			},
			close: () => marks.flush(),
		};
	};
