import { dlopen, FFIType, type Pointer, ptr } from "bun:ffi";

const { pointer: P, bool: B } = FFIType;
const LIBOBJC = "/usr/lib/libobjc.A.dylib";

function msgSend<F>(args: FFIType[], returns: FFIType): F {
	return dlopen(LIBOBJC, {
		objc_msgSend: { args: [P, P, ...args], returns },
	}).symbols.objc_msgSend as unknown as F;
}

type Runtime = {
	getClass: (name: Pointer) => Pointer | null;
	sel: (name: Pointer) => Pointer | null;
	send0: (target: Pointer, sel: Pointer) => Pointer | null;
	send1: (target: Pointer, sel: Pointer, a: Pointer) => Pointer | null;
	sendMain: (
		target: Pointer,
		sel: Pointer,
		a: Pointer,
		b: Pointer,
		wait: boolean,
	) => void;
};
let objc: Runtime | undefined;

function runtime(): Runtime {
	if (objc) return objc;
	const lib = dlopen(LIBOBJC, {
		objc_getClass: { args: [P], returns: P },
		sel_registerName: { args: [P], returns: P },
	}).symbols;
	const made: Runtime = {
		getClass: lib.objc_getClass as Runtime["getClass"],
		sel: lib.sel_registerName as Runtime["sel"],
		send0: msgSend([], P),
		send1: msgSend([P], P),
		sendMain: msgSend([P, P, B], FFIType.void),
	};
	objc = made;
	return made;
}

const cString = (text: string) => Buffer.from(`${text}\0`, "utf8");

export function setDockIcon(path: string): void {
	if (process.platform !== "darwin") return;
	const o = runtime();
	const name = (text: string) => {
		const buffer = cString(text);
		return { buffer, at: ptr(buffer) };
	};
	const cls = (text: string) => {
		const n = name(text);
		const found = o.getClass(n.at);
		if (!found) throw new Error(`No Objective-C class ${text}.`);
		return found;
	};
	const sel = (text: string) => {
		const n = name(text);
		const found = o.sel(n.at);
		if (!found) throw new Error(`No selector ${text}.`);
		return found;
	};

	const file = name(path);
	const string = o.send1(
		o.send0(cls("NSString"), sel("alloc")) as Pointer,
		sel("initWithUTF8String:"),
		file.at,
	);
	if (!string) return;
	const image = o.send1(
		o.send0(cls("NSImage"), sel("alloc")) as Pointer,
		sel("initWithContentsOfFile:"),
		string,
	);
	if (!image) return;
	const app = o.send0(cls("NSApplication"), sel("sharedApplication"));
	if (!app) return;
	o.sendMain(
		app,
		sel("performSelectorOnMainThread:withObject:waitUntilDone:"),
		sel("setApplicationIconImage:"),
		image,
		false,
	);
}
