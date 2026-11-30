import type { NotRead } from "../../../contract";
import { PERSONAL_ON_HOST } from "./secret-scopes";

export const PROJECT_UNREACHABLE =
	"Night Shift could not read this project's secrets now. Check that this computer is online, then try again.";

export const PERSONAL_UNREACHABLE =
	"Night Shift could not read your Personal secrets now. Check that this computer is online, then try again.";

export const NEEDS_A_VALUE = "A secret needs a value.";

export function noValueHere(name: string): string {
	return `This computer has no saved value of ${name}.`;
}

export function notPersonal(name: string): string {
	return `${name} is not a Personal secret.`;
}

export function notInProject(name: string): string {
	return `${name} is not a secret of this project.`;
}

export function notInSpace(name: string): string {
	return `${name} is not a secret of this Space.`;
}

export function unreachableNote(found: NotRead): string {
	return [
		found.projectUnreachable ? ` ${PROJECT_UNREACHABLE}` : "",
		found.unreachable ? ` ${PERSONAL_UNREACHABLE}` : "",
		found.personalHere ? ` ${PERSONAL_ON_HOST}` : "",
	].join("");
}

export function notReadLine(
	what: "listed" | "read",
	scope: "Personal" | "Project",
): string {
	return `[secrets] the ${scope} secrets were not ${what}:`;
}
