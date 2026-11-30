import { Refusal } from "@nightshift/refusal";

const OBJECT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// biome-ignore lint/suspicious/noControlCharactersInRegex: a name of git holds none.
const NOT_IN_A_BRANCH = /[\u0000- \u007f~^:?*[\\]/;

export function objectId(value: unknown): string {
	if (typeof value !== "string" || !OBJECT_ID.test(value)) {
		throw new Refusal("invalid", "That is not the id of a git object.");
	}
	return value;
}

export function branchName(value: unknown): string {
	if (typeof value !== "string" || !isBranchName(value)) {
		throw new Refusal("invalid", "That is not the name of a branch.");
	}
	return value;
}

function isBranchName(name: string): boolean {
	if (
		name.startsWith("-") ||
		name === "@" ||
		name === "HEAD" ||
		name.endsWith(".")
	)
		return false;
	if (NOT_IN_A_BRANCH.test(name)) return false;
	if (name.includes("..") || name.includes("@{")) return false;
	return name
		.split("/")
		.every(
			(part) => part !== "" && !part.startsWith(".") && !part.endsWith(".lock"),
		);
}

export function revision(value: unknown): string {
	if (
		typeof value !== "string" ||
		value === "" ||
		value.startsWith("-") ||
		value.includes("\0")
	) {
		throw new Refusal("invalid", "That is not a branch or a commit.");
	}
	return value;
}
