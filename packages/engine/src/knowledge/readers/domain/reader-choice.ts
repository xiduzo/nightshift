import {
	PAGE_READER_DEFAULTS,
	type PageReaderSetting,
} from "@nightshift/flows";

export type ReaderSecret = (name: string) => Promise<string | undefined>;

export type ServiceSetting = Exclude<PageReaderSetting, { kind: "nightshift" }>;

export function keyNameOf(setting: ServiceSetting): string {
	return setting.secret ?? PAGE_READER_DEFAULTS[setting.kind].secret;
}

export function addressOf(setting: ServiceSetting): string {
	return setting.address ?? PAGE_READER_DEFAULTS[setting.kind].address;
}

export async function readerOf<Reader>(
	setting: PageReaderSetting,
	secret: ReaderSecret | undefined,
	build: {
		local: Reader;
		service(
			kind: ServiceSetting["kind"],
			options: { address: string; key?: string },
		): Reader;
	},
): Promise<Reader> {
	if (setting.kind === "nightshift") return build.local;
	const key = await keyOf(setting, secret);
	return build.service(setting.kind, {
		address: addressOf(setting),
		...(key ? { key } : {}),
	});
}

export async function keyOf(
	setting: ServiceSetting,
	secret: ReaderSecret | undefined,
): Promise<string | undefined> {
	return (
		(await secret?.(keyNameOf(setting)).catch(() => undefined)) || undefined
	);
}
