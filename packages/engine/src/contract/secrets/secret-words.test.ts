import { describe, expect, test } from "bun:test";
import { missingSecrets } from "./secret-words";

const orElse = (it: string) => `remove ${it} from the node`;

describe("missingSecrets", () => {
	test("a secret that is not saved says where to save it", () => {
		expect(missingSecrets("The command", ["DB_URL"], {}, orElse)).toBe(
			"The command needs the secret DB_URL, but it is not saved. Save it on the Secrets page, or remove it from the node.",
		);
	});

	test("secrets of the project that could not be read lead the words, with the Host that keeps them, and do not say that they are not saved", () => {
		expect(
			missingSecrets(
				"The command",
				["DB_URL"],
				{ projectUnreachable: true },
				orElse,
			),
		).toBe(
			"Night Shift could not read the secrets of this project now, so the command did not get DB_URL. The Host of this Space keeps them. Check that this computer and that Host are online, then try again.",
		);
	});

	test("Personal secrets that could not be read name the home Host, and a name keeps its capital", () => {
		expect(
			missingSecrets(
				"Goose",
				["GOOSE_KEY", "GOOSE_ORG"],
				{ unreachable: true },
				() => "remove the reference",
			),
		).toBe(
			"Night Shift could not read your Personal secrets now, so Goose did not get GOOSE_KEY, GOOSE_ORG. Your home Host keeps them. Check that this computer and that Host are online, then try again.",
		);
	});

	test("a Personal secret on a Host says that it does not work there", () => {
		expect(
			missingSecrets("The request", ["TOKEN"], { personalHere: true }, orElse),
		).toBe(
			"The request needs the secret TOKEN, but it is not saved. Save it on the Secrets page, or remove it from the node. Personal secrets do not work on the Host. Move it to the Space or the project.",
		);
	});
});
