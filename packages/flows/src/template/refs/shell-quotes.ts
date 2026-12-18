import { forEachChild, parse, type SyntaxNode } from "unbash";
import { TEMPLATE_REF } from "./template";

type Span = { from: number; to: number };

function literalSpans(command: string): Span[] {
	const spans: Span[] = [];
	const visit = (node: SyntaxNode): void => {
		if (node.type === "SingleQuoted" || node.type === "AnsiCQuoted") {
			spans.push({ from: node.pos, to: node.end });
		} else if (node.type === "HereDoc" && node.delimiter?.quoted) {
			spans.push({ from: node.body.pos, to: node.body.end });
		}
		forEachChild(node, visit);
	};
	visit(parse(command));
	return spans;
}

const KEPT_MAX = 500;
const kept = new Map<string, readonly string[]>();

export function templatesInLiteralShellText(
	command: string,
): readonly string[] {
	const known = kept.get(command);
	if (known) return known;
	const found = scan(command);
	if (kept.size >= KEPT_MAX) kept.clear();
	kept.set(command, found);
	return found;
}

function scan(command: string): readonly string[] {
	const refs = [...command.matchAll(TEMPLATE_REF)];
	if (refs.length === 0 || (!command.includes("'") && !command.includes("<<")))
		return [];
	const spans = literalSpans(command);
	return refs
		.filter(({ index }) =>
			spans.some(({ from, to }) => index >= from && index < to),
		)
		.map(([raw]) => raw);
}
