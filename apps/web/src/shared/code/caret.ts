const COPIED = [
	"boxSizing",
	"width",
	"paddingTop",
	"paddingRight",
	"paddingBottom",
	"paddingLeft",
	"borderTopWidth",
	"borderRightWidth",
	"borderBottomWidth",
	"borderLeftWidth",
	"fontFamily",
	"fontSize",
	"fontWeight",
	"fontStyle",
	"letterSpacing",
	"lineHeight",
	"tabSize",
	"textIndent",
	"whiteSpace",
	"wordBreak",
	"overflowWrap",
] as const;

export function caretRect(
	field: HTMLTextAreaElement | HTMLInputElement,
	index: number,
): DOMRect {
	const style = getComputedStyle(field);
	const mirror = document.createElement("div");
	for (const key of COPIED) mirror.style[key] = style[key];
	mirror.style.position = "absolute";
	mirror.style.visibility = "hidden";
	mirror.style.top = "0";
	mirror.style.left = "-9999px";
	if (field instanceof HTMLInputElement) mirror.style.whiteSpace = "pre";
	mirror.textContent = field.value.slice(0, index);
	const mark = document.createElement("span");
	mark.textContent = "\u200b";
	mirror.append(mark);
	document.body.append(mirror);
	const box = field.getBoundingClientRect();
	const left = box.left + mark.offsetLeft - field.scrollLeft;
	const top = box.top + mark.offsetTop - field.scrollTop;
	const height = mark.offsetHeight || Number.parseFloat(style.lineHeight) || 16;
	mirror.remove();
	return new DOMRect(left, top, 1, height);
}
