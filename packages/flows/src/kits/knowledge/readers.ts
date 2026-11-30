import { z } from "zod";
import { secretNameSchema } from "../../nodes";

export const PAGE_READER_KINDS = ["nightshift", "jina", "firecrawl"] as const;
export type PageReaderKind = (typeof PAGE_READER_KINDS)[number];

export const PAGE_READER_DEFAULTS = {
	nightshift: null,
	jina: { address: "https://r.jina.ai/", secret: "JINA_API_KEY" },
	firecrawl: {
		address: "https://api.firecrawl.dev",
		secret: "FIRECRAWL_API_KEY",
	},
} as const satisfies Record<
	PageReaderKind,
	{ address: string; secret: string } | null
>;

const readerAddressSchema = z
	.string()
	.trim()
	.max(500)
	.refine(
		(value) => {
			try {
				const url = new URL(value);
				return (
					(url.protocol === "https:" || url.protocol === "http:") &&
					url.username === "" &&
					url.password === ""
				);
			} catch {
				return false;
			}
		},
		{ message: "Use an address such as https://reader.example.com/." },
	);

export const pageReaderSettingSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("nightshift") }),
	z.object({
		kind: z.literal("jina"),
		address: readerAddressSchema.optional(),
		secret: secretNameSchema.optional(),
	}),
	z.object({
		kind: z.literal("firecrawl"),
		address: readerAddressSchema.optional(),
		secret: secretNameSchema.optional(),
	}),
]);
export type PageReaderSetting = z.infer<typeof pageReaderSettingSchema>;

export const DEFAULT_PAGE_READER: PageReaderSetting = { kind: "nightshift" };

export const PAGE_READER_ENV = {
	url: "NS_READER_URL",
	token: "NS_READER_TOKEN",
} as const;

export const PAGE_READ_HEADER = "x-nightshift-read";
