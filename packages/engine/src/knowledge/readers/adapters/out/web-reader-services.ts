import type { AddressRules } from "../../../../web-access";
import type { ReaderServices } from "../../application/ports";
import { firecrawlReader } from "./firecrawl-page-reader";
import { jinaReader } from "./jina-page-reader";
import { localReader } from "./local-page-reader";

export function webReaderServices(deps: {
	rules: () => AddressRules;
}): ReaderServices {
	const local = localReader({ rules: deps.rules });
	return {
		local,
		look: local.look,
		service(kind, options) {
			const service = { ...options, rules: deps.rules };
			return kind === "jina" ? jinaReader(service) : firecrawlReader(service);
		},
	};
}
