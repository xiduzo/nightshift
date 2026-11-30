import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

const INLINE = new Set<Nodes["type"]>([
	"emphasis",
	"strong",
	"delete",
	"link",
	"linkReference",
	"paragraph",
	"heading",
	"tableCell",
]);

export function plainText(markdown: string): string {
	const tree = fromMarkdown(markdown, {
		extensions: [gfm()],
		mdastExtensions: [gfmFromMarkdown()],
	});
	return textOf(tree).replace(/\s+/g, " ").trim();
}

function textOf(node: Nodes): string {
	switch (node.type) {
		case "text":
		case "inlineCode":
		case "code":
		case "html":
			return node.value;
		case "image":
		case "imageReference":
			return node.alt ?? "";
		case "break":
			return " ";
	}
	if (!("children" in node)) return "";
	const parts = (node.children as Nodes[]).map(textOf);
	return parts.join(INLINE.has(node.type) ? "" : " ");
}
