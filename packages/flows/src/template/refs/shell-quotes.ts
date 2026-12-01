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

export function templatesInLiteralShellText(command: string): string[] {
	const spans = literalSpans(command);
	return [...command.matchAll(TEMPLATE_REF)]
		.filter(({ index }) =>
			spans.some(({ from, to }) => index >= from && index < to),
		)
		.map(([raw]) => raw);
}
