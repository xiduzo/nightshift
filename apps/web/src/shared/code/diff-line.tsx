import { CodeBlockLine } from "@nightshift/ui/components/code-block";
import { cn } from "@nightshift/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";

import { leadingIndent } from "./leading-indent";
import { useHighlightedCode } from "./use-highlighted-code";

export type DiffLineVariant = "added" | "removed" | "default";

function DiffLine({
	variant,
	indent,
	children,
}: {
	variant: DiffLineVariant;
	indent: number;
	children: ReactNode;
}) {
	return (
		<CodeBlockLine
			variant={variant}
			style={
				indent > 0 ? ({ "--hang": `${indent}ch` } as CSSProperties) : undefined
			}
			className={cn(
				variant === "added" &&
					"bg-green-600/10 after:text-green-700 dark:bg-green-400/10 dark:after:text-green-400",
				indent > 0 &&
					"ps-[calc(var(--spacing)*4+var(--hang))] indent-[calc(var(--hang)*-1)] group-data-[size=sm]/code-block:ps-[calc(var(--spacing)*3+var(--hang))] after:indent-0",
			)}
		>
			{children}
		</CodeBlockLine>
	);
}

export function DiffLines({
	lines,
	language = "text",
}: {
	lines: readonly { variant: DiffLineVariant; text: string }[];
	language?: string;
}) {
	const highlighted = useHighlightedCode(
		lines.map((line) => line.text).join("\n"),
		language,
	);
	return lines.map((line, index) => (
		<DiffLine
			key={index}
			variant={line.variant}
			indent={leadingIndent(line.text)}
		>
			{highlighted[index] ?? line.text}
		</DiffLine>
	));
}
