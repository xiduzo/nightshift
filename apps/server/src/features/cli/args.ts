import { existsSync } from "node:fs";
import { resolve } from "node:path";

export class BadArguments extends Error {}

export type ArgReader = {
	flags?: Record<string, () => void>;
	values?: Record<string, (value: string | undefined, flag: string) => void>;
	other?: (arg: string) => void;
};

export function readArgs(
	argv: readonly string[],
	{ flags = {}, values = {}, other }: ArgReader,
): void {
	const args = [...argv];
	while (args.length > 0) {
		const arg = args.shift() as string;
		if (Object.hasOwn(flags, arg)) flags[arg]?.();
		else if (Object.hasOwn(values, arg)) values[arg]?.(args.shift(), arg);
		else if (other) other(arg);
		else throw new BadArguments();
	}
}

type KeysOf<T, V> = {
	[K in keyof T]-?: T[K] extends V ? K : never;
}[keyof T];

export function turnOn<T extends object>(options: T, key: KeysOf<T, boolean>) {
	return () => {
		Object.assign(options, { [key]: true });
	};
}

export function keep<T extends object>(
	options: T,
	key: KeysOf<T, string | null>,
) {
	return (value: string | undefined) => {
		if (value !== undefined) Object.assign(options, { [key]: value });
	};
}

export function required(
	set: (value: string) => void,
	why?: (flag: string) => string,
) {
	return (value: string | undefined, flag: string) => {
		if (!value) throw new BadArguments(why?.(flag));
		set(value);
	};
}

export const needsValue = (flag: string) => `${flag} needs a value.`;

export function projectArgument(cwd: string, value: string): string {
	const folder = resolve(cwd, value);
	return existsSync(folder) ? folder : value;
}
