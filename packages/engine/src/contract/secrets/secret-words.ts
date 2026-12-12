import type { NotRead } from "./secret-use";

const PERSONAL_ON_HOST =
	"Personal secrets do not work on the Host. Move it to the Space or the project.";

const PROJECT = {
	secrets: "the secrets of this project",
	host: "the Host of this Space",
};

const PERSONAL = { secrets: "your Personal secrets", host: "your home Host" };

function inSentence(subject: string): string {
	return subject.startsWith("The ") ? `the ${subject.slice(4)}` : subject;
}

function startOfSentence(text: string): string {
	return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function missingSecrets(
	subject: string,
	missing: readonly string[],
	found: NotRead,
	orElse: (it: string) => string,
): string {
	const names = missing.join(", ");
	const onHost = found.personalHere ? ` ${PERSONAL_ON_HOST}` : "";
	const notRead = [
		...(found.projectUnreachable ? [PROJECT] : []),
		...(found.unreachable ? [PERSONAL] : []),
	];
	if (notRead.length > 0) {
		const one = notRead.length === 1;
		const secrets = notRead.map((scope) => scope.secrets).join(" and ");
		const hosts = notRead.map((scope) => scope.host).join(" and ");
		return `Night Shift could not read ${secrets} now, so ${inSentence(subject)} did not get ${names}. ${startOfSentence(hosts)} ${one ? "keeps" : "keep"} them. Check that this computer and ${one ? "that Host" : "those Hosts"} are online, then try again.${onHost}`;
	}
	const [noun, isNot, it] =
		missing.length === 1
			? ["secret", "it is", "it"]
			: ["secrets", "they are", "them"];
	return `${subject} needs the ${noun} ${names}, but ${isNot} not saved. Save ${it} on the Secrets page, or ${orElse(it)}.${onHost}`;
}
