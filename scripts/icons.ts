import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { parseArgs } from "node:util";

import { Resvg } from "@resvg/resvg-js";

const root = join(import.meta.dir, "..");
const DARK = "#0a0a0a";
const WAITING_LIGHT = "#975800";
const WAITING_DARK = "#f7bc50";

const { values, positionals } = parseArgs({
	args: Bun.argv.slice(2),
	options: { light: { type: "string" } },
	allowPositionals: true,
});

function dataUrl(path: string): string {
	const type = { ".svg": "image/svg+xml", ".png": "image/png" }[
		extname(path).toLowerCase()
	];
	if (!type) throw new Error(`Give an SVG or PNG file, not ${path}.`);
	return `data:${type};base64,${readFileSync(path).toString("base64")}`;
}

function openmoji(code: string): string {
	const source = readFileSync(
		Bun.resolveSync(`openmoji/color/svg/${code}.svg`, import.meta.dir),
		"utf8",
	).replace('viewBox="0 0 72 72"', 'viewBox="7 7 58 58"');
	return `data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}`;
}

const STATIC_MOON = "1F318";
const mark = positionals[0] ? dataUrl(positionals[0]) : openmoji(STATIC_MOON);
const markLight = values.light ? dataUrl(values.light) : mark;

function place(href: string, size: number, attributes = ""): string {
	const at = (64 - size) / 2;
	return `<image href="${href}" x="${at}" y="${at}" width="${size}" height="${size}" ${attributes}/>`;
}

function silhouette(colour: string): string {
	return `<filter id="s" color-interpolation-filters="sRGB"><feColorMatrix type="luminanceToAlpha" result="l"/><feComponentTransfer in="l" result="a"><feFuncA type="discrete" tableValues="0 1"/></feComponentTransfer><feFlood flood-color="${colour}"/><feComposite in2="a" operator="in"/></filter>`;
}

const svg = (body: string, title = "Night Shift") =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><title>${title}</title>${body}</svg>\n`;

const tile = svg(
	`<rect width="64" height="64" fill="${DARK}"/>${place(mark, 40)}`,
);
const macTile = svg(
	`<rect x="6.25" y="6.25" width="51.5" height="51.5" rx="11.6" fill="${DARK}"/>${place(mark, 36)}`,
);
const androidForeground = svg(place(mark, 27));
const androidBackground = svg(`<rect width="64" height="64" fill="${DARK}"/>`);
const androidMonochrome = svg(
	`${silhouette("#ffffff")}${place(mark, 27, 'filter="url(#s)"')}`,
);
const splashLight = svg(place(markLight, 52));
const splashDark = svg(place(mark, 52));

const themed =
	"<style>.dark{display:none}@media (prefers-color-scheme: dark){.light{display:none}.dark{display:inline}}</style>";
const favicon = svg(
	`${themed}${place(markLight, 60, 'class="light"')}${place(mark, 60, 'class="dark"')}`,
);

function write(path: string, data: string | Buffer) {
	const out = join(root, path);
	mkdirSync(dirname(out), { recursive: true });
	writeFileSync(out, data);
	console.log(path);
}

function png(source: string, size: number, path: string, retina = false) {
	const image = new Resvg(source, {
		fitTo: { mode: "width", value: size },
		font: { loadSystemFonts: false },
	});
	const data = image.render().asPng();
	write(path, retina ? at144Dpi(data) : data);
}

function at144Dpi(png: Buffer): Buffer {
	const pixelsPerMetre = Math.round(144 / 0.0254);
	const body = Buffer.alloc(13);
	body.write("pHYs", 0, "latin1");
	body.writeUInt32BE(pixelsPerMetre, 4);
	body.writeUInt32BE(pixelsPerMetre, 8);
	body.writeUInt8(1, 12);
	const chunk = Buffer.alloc(21);
	chunk.writeUInt32BE(9, 0);
	body.copy(chunk, 4);
	chunk.writeUInt32BE(Bun.hash.crc32(body), 17);
	return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
}

const web = "apps/web/public";
write(`${web}/favicon.svg`, favicon);
write(`${web}/app-icon.svg`, tile);
png(tile, 180, `${web}/apple-touch-icon.png`);
png(tile, 192, `${web}/icon-192.png`);
png(tile, 512, `${web}/icon-512.png`);

const mobile = "apps/mobile/assets/images";
png(tile, 1024, `${mobile}/icon.png`);
png(tile, 48, `${mobile}/favicon.png`);
png(androidForeground, 512, `${mobile}/android-icon-foreground.png`);
png(androidBackground, 512, `${mobile}/android-icon-background.png`);
png(androidMonochrome, 432, `${mobile}/android-icon-monochrome.png`);
png(splashLight, 1024, `${mobile}/splash-icon.png`);
png(splashDark, 1024, `${mobile}/splash-icon-dark.png`);

const desktop = "apps/desktop/assets";
for (const size of [16, 32, 128, 256, 512]) {
	png(macTile, size, `${desktop}/icon.iconset/icon_${size}x${size}.png`);
	png(macTile, size * 2, `${desktop}/icon.iconset/icon_${size}x${size}@2x.png`);
}
png(tile, 512, `${desktop}/icon.png`);

const MOON = [
	"1F311",
	"1F312",
	"1F313",
	"1F314",
	"1F315",
	"1F316",
	"1F317",
	"1F318",
];
MOON.forEach((code, phase) => {
	const moon = openmoji(code);
	write(`${web}/moon/${phase}.svg`, svg(place(moon, 60)));
	write(
		`${web}/moon/${phase}-waiting.svg`,
		svg(
			`<style>.dot{fill:${WAITING_LIGHT}}@media (prefers-color-scheme: dark){.dot{fill:${WAITING_DARK}}}</style>
	<mask id="cut"><rect width="64" height="64" fill="#fff"/><circle cx="50" cy="14" r="17" fill="#000"/></mask>
	<g mask="url(#cut)">${place(moon, 60)}</g>
	<circle class="dot" cx="50" cy="14" r="13"/>`,
			"Night Shift: a Gate waits for you",
		),
	);
	png(svg(place(moon, 57)), 36, `${desktop}/moon/tray-${phase}.png`, true);
	png(
		svg(
			`<rect x="6.25" y="6.25" width="51.5" height="51.5" rx="11.6" fill="${DARK}"/>${place(moon, 36)}`,
		),
		1024,
		`${desktop}/moon/dock-${phase}.png`,
	);
});
