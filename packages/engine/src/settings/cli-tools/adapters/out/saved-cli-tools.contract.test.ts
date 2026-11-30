import { migratedDb } from "@nightshift/db/testing";
import { openDeviceDocument } from "../../../../documents";
import { inMemorySavedCliTools } from "./in-memory-saved-cli-tools";
import { savedCliToolsContract } from "./saved-cli-tools.contract";
import { yjsSavedCliTools } from "./yjs-saved-cli-tools";

savedCliToolsContract("in memory", async () => {
	const saved = inMemorySavedCliTools();
	return {
		saved,
		put: async (name, value) => saved.put(name, value),
		close: async () => {},
	};
});

savedCliToolsContract("the Device document, on libsql in memory", async () => {
	const db = await migratedDb();
	const document = await openDeviceDocument({ db, deviceId: "device-1" });
	return {
		saved: yjsSavedCliTools(document),
		put: (name, value) =>
			document.change(() => {
				document.cliTools.set(name, value);
			}),
		close: async () => {},
	};
});
