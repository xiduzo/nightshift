import {
	type Flow,
	type FlowSection,
	parentSection,
	sectionLevel,
	sectionPath,
} from "@nightshift/flows";
import { useMemo } from "react";

export function useOpenSection(flow: Flow, openId: string | null) {
	return useMemo(() => {
		const path = openId ? sectionPath(flow, openId) : [];
		const section: FlowSection | null = path.at(-1) ?? null;
		return {
			section,
			path,
			up: section ? (parentSection(flow, section.id)?.id ?? null) : null,
			view: sectionLevel(flow, section?.id ?? null),
		};
	}, [flow, openId]);
}

type Size = { width: number; height: number };

const OPEN_SHARE = 0.9;
const CLOSE_SHARE = 0.4;
const CLOSED_SHARE = 0.55;
const FIT_ROOM = 0.85;

export function opensOnZoomIn({
	box,
	canvas,
	zoom,
	maxZoom,
}: {
	box: Size;
	canvas: Size;
	zoom: number;
	maxZoom: number;
}): boolean {
	if (zoom >= maxZoom * 0.99) return true;
	return (
		box.width * zoom >= canvas.width * OPEN_SHARE ||
		box.height * zoom >= canvas.height * OPEN_SHARE
	);
}

export function closesOnZoomOut({
	content,
	canvas,
	zoom,
	minZoom,
	fitMaxZoom = 1,
}: {
	content: Size;
	canvas: Size;
	zoom: number;
	minZoom: number;
	fitMaxZoom?: number;
}): boolean {
	if (zoom <= minZoom * 1.01) return true;
	const fit = Math.min(
		fitMaxZoom,
		(canvas.width * FIT_ROOM) / Math.max(content.width, 1),
		(canvas.height * FIT_ROOM) / Math.max(content.height, 1),
	);
	return zoom <= fit * CLOSE_SHARE;
}

export function zoomAfterClose({
	box,
	canvas,
	minZoom,
	maxZoom,
}: {
	box: Size;
	canvas: Size;
	minZoom: number;
	maxZoom: number;
}): number {
	const zoom = Math.min(
		(canvas.width * CLOSED_SHARE) / Math.max(box.width, 1),
		(canvas.height * CLOSED_SHARE) / Math.max(box.height, 1),
		maxZoom * 0.8,
	);
	return Math.max(zoom, minZoom);
}

export type Rect = { x: number; y: number; width: number; height: number };
export type Transform = { x: number; y: number; zoom: number };

export function handOver(from: Rect, to: Rect, now: Transform): Transform {
	const width = from.width * now.zoom;
	const height = from.height * now.zoom;
	const zoom = Math.min(
		width / Math.max(to.width, 1),
		height / Math.max(to.height, 1),
	);
	const centre = {
		x: (from.x + from.width / 2) * now.zoom + now.x,
		y: (from.y + from.height / 2) * now.zoom + now.y,
	};
	return {
		x: centre.x - (to.x + to.width / 2) * zoom,
		y: centre.y - (to.y + to.height / 2) * zoom,
		zoom,
	};
}
