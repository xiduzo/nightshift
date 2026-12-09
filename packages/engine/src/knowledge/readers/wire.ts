import { PAGE_READER_ENV } from "@nightshift/flows";
import { now } from "@nightshift/time";
import type { Access } from "../../access";
import type { AddressRules } from "../../web-access";
import type { KnowledgeDocuments } from "../sync";
import { openReaderRoute } from "./adapters/in/reader-endpoint";
import { stepRoute } from "./adapters/in/step-route";
import { fsReadMarks } from "./adapters/out/fs-read-marks";
import { webReaderServices } from "./adapters/out/web-reader-services";
import { webSiteFacts } from "./adapters/out/web-site-facts";
import { checkReaderReady } from "./application/check-reader-ready";
import { chooseReader } from "./application/choose-reader";
import { lookAtLinks } from "./application/look-at-links";
import { openStepReader } from "./application/open-step-reader";
import { createLookMemo } from "./domain/link-look";
import type { ReaderSecret } from "./domain/reader-choice";

export type ReadersDeps = {
	access: Pick<Access, "openSpace">;
	dataDir: string;
	documents: Pick<KnowledgeDocuments, "open">;
	rules: () => AddressRules;
	secret?: ReaderSecret;
	clock?: () => number;
};

export type PageReaders = {
	forStep(
		projectId: string,
		secret: ReaderSecret,
	): Promise<{ env: Record<string, string>; close(): Promise<void> }>;
	look: ReturnType<typeof lookAtLinks>;
	ready: ReturnType<typeof checkReaderReady>;
	choose: ReturnType<typeof chooseReader>;
	close(): Promise<void>;
};

export function wireReaders(deps: ReadersDeps): PageReaders {
	const services = webReaderServices({ rules: deps.rules });
	const marks = fsReadMarks(deps.dataDir);
	const secret = deps.secret ? { secret: deps.secret } : {};
	const look = lookAtLinks({
		access: deps.access,
		documents: deps.documents,
		services,
		sites: webSiteFacts({ rules: deps.rules }),
		memo: createLookMemo(),
		...secret,
		now: deps.clock ?? now,
	});
	const open = openStepReader({
		documents: deps.documents,
		services,
		marks,
		now: deps.clock ?? now,
	});
	const ready = checkReaderReady({ documents: deps.documents, ...secret });
	const choose = chooseReader({
		access: deps.access,
		documents: deps.documents,
	});
	return {
		async forStep(projectId, secret) {
			const reader = await open({ projectId, secret });
			const route = await openReaderRoute(stepRoute(reader));
			return {
				env: {
					[PAGE_READER_ENV.url]: route.url,
					[PAGE_READER_ENV.token]: route.token,
				},
				async close() {
					route.close();
					await reader.close();
				},
			};
		},
		look,
		ready,
		choose,
		close: () => marks.flush(),
	};
}
