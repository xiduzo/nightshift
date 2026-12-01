/// <reference types="bun" />
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { outcomeColors } from "@nightshift/flows";

import { outcomeVariable } from "./outcome-variables";

const PHONE = readFileSync(
	join(
		import.meta.dir,
		"../../../../../packages/ui-native/src/styles/global.css",
	),
	"utf8",
);

test("each flow color reads a token that the phone's CSS defines", () => {
	for (const color of outcomeColors) {
		expect(PHONE).toContain(`${outcomeVariable(color)}:`);
	}
});
