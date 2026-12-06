import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { createSync } from "./sync";

describe("the bridge of a document the relay loads again", () => {
	test("a document that loads again before the last one has unloaded keeps its bridge and its hold", async () => {
		const owned = new Y.Doc();
		let released = 0;
		const bridge = createSync({
			document: async () => owned,
			hold: async () => ({
				doc: owned,
				release: () => {
					released += 1;
				},
			}),
			authorize: async () => "write" as const,
		});
		const documentName = "flows-history:shop";
		const load = (document: Y.Doc) =>
			bridge.hocuspocus.hooks("onLoadDocument", {
				documentName,
				document,
			} as never);
		const first = new Y.Doc();
		await load(first);
		first.destroy();
		const second = new Y.Doc();
		await load(second);
		await bridge.hocuspocus.hooks("afterUnloadDocument", {
			documentName,
		} as never);
		owned.getMap("facts").set("from", "the owner");
		expect(second.getMap("facts").get("from")).toBe("the owner");
		expect(released).toBe(1);
		await bridge.close();
		expect(released).toBe(2);
	});
});
