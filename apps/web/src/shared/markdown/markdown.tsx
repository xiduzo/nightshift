import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@nightshift/ui/components/table";
import { cn } from "@nightshift/ui/lib/utils";
import {
	Fragment,
	memo,
	type ReactNode,
	useEffect,
	useMemo,
	useState,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownBlocks } from "./blocks";

function TextLink({ href, children }: { href?: string; children?: ReactNode }) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noreferrer"
			className="break-all text-primary underline underline-offset-3"
		>
			{children}
		</a>
	);
}

export type LinkView = (link: {
	href: string | undefined;
	children: ReactNode;
}) => ReactNode | undefined;

function Heading({ children }: { children?: React.ReactNode }) {
	return <h3 className="pt-1 text-sm font-semibold">{children}</h3>;
}

const COMPONENTS: Components = {
	h1: Heading,
	h2: Heading,
	h3: Heading,
	h4: Heading,
	h5: Heading,
	h6: Heading,
	p: ({ children }) => <p className="leading-relaxed">{children}</p>,
	ul: ({ children }) => (
		<ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>
	),
	ol: ({ children }) => (
		<ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>
	),
	a: ({ href, children }) => <TextLink href={href}>{children}</TextLink>,
	code: ({ children }) => (
		<code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
			{children}
		</code>
	),
	pre: ({ children }) => (
		<pre className="overflow-x-auto rounded-md bg-muted/40 p-3 text-xs [&_code]:bg-transparent [&_code]:p-0">
			{children}
		</pre>
	),
	blockquote: ({ children }) => (
		<blockquote className="border-l-2 pl-3 text-muted-foreground">
			{children}
		</blockquote>
	),
	table: ({ children }) => <Table className="text-xs">{children}</Table>,
	thead: ({ children }) => <TableHeader>{children}</TableHeader>,
	tbody: ({ children }) => <TableBody>{children}</TableBody>,
	tr: ({ children }) => <TableRow>{children}</TableRow>,
	th: ({ children }) => <TableHead>{children}</TableHead>,
	td: ({ children }) => <TableCell>{children}</TableCell>,
	img: ImageLink,
};

function ImageLink({ src, alt }: { src?: string | Blob; alt?: string }) {
	const href = typeof src === "string" && src !== "" ? src : undefined;
	const words = alt?.trim();
	if (!href) return words ? <span>{words}</span> : null;
	return <TextLink href={href}>{words || href}</TextLink>;
}

const PLUGINS = [remarkGfm];

const MarkdownBlock = memo(function MarkdownBlock({
	text,
	components,
}: {
	text: string;
	components: Components;
}) {
	return (
		<ReactMarkdown remarkPlugins={PLUGINS} components={components}>
			{text}
		</ReactMarkdown>
	);
});

const PACED_CHARS = 8000;
const PACED_MS = 250;

function PacedBlock({
	text,
	components,
}: {
	text: string;
	components: Components;
}) {
	const [pace, setPace] = useState({ shown: text, closed: false });
	const long = text.length > PACED_CHARS;
	const held = long && pace.closed && text.startsWith(pace.shown);
	if (long && !held && pace.shown !== text) {
		setPace({ shown: text, closed: true });
	}
	useEffect(() => {
		if (!pace.closed) return;
		const timer = setTimeout(
			() => setPace({ shown: pace.shown, closed: false }),
			PACED_MS,
		);
		return () => clearTimeout(timer);
	}, [pace]);
	return (
		<MarkdownBlock text={held ? pace.shown : text} components={components} />
	);
}

export function Markdown({
	text,
	link,
	className,
}: {
	text: string;
	link?: LinkView;
	className?: string;
}) {
	const components = useMemo<Components>(
		() =>
			link
				? {
						...COMPONENTS,
						a: ({ href, children }) =>
							link({ href, children }) ?? (
								<TextLink href={href}>{children}</TextLink>
							),
					}
				: COMPONENTS,
		[link],
	);
	const [first] = useState(text);
	const blocks = text === first ? [text] : markdownBlocks(text);
	return (
		<div
			className={cn(
				"flex max-w-prose min-w-0 flex-col gap-2 text-sm break-words",
				className,
			)}
		>
			{blocks.map((block, at) => (
				<Fragment key={at}>
					{at > 0 ? "\n" : null}
					<PacedBlock text={block} components={components} />
				</Fragment>
			))}
		</div>
	);
}

const INLINE_ELEMENTS = ["p", "strong", "em", "del", "code", "a"];
const INLINE_NO_LINKS = INLINE_ELEMENTS.filter((e) => e !== "a");
const INLINE_COMPONENTS: Components = {
	p: ({ children }) => children,
	a: COMPONENTS.a,
	code: COMPONENTS.code,
};

export const InlineMarkdown = memo(function InlineMarkdown({
	text,
	links = true,
}: {
	text: string;
	links?: boolean;
}) {
	return (
		<ReactMarkdown
			remarkPlugins={PLUGINS}
			allowedElements={links ? INLINE_ELEMENTS : INLINE_NO_LINKS}
			unwrapDisallowed
			components={INLINE_COMPONENTS}
		>
			{text}
		</ReactMarkdown>
	);
});
