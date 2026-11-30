self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

function pathOf(push) {
	if (push.kind === "gate-opened" && push.runId && push.stepId) {
		return `/inbox?gate=${encodeURIComponent(push.stepId)}`;
	}
	if (
		(push.kind === "run-finished" ||
			push.kind === "run-failed" ||
			push.kind === "device-wait" ||
			push.kind === "flow-needs-a-look") &&
		push.runId
	) {
		return `/runs/${encodeURIComponent(push.runId)}`;
	}
	return "/inbox";
}

self.addEventListener("push", (event) => {
	let push = null;
	try {
		push = event.data ? event.data.json() : null;
	} catch {
		push = null;
	}
	if (!push || typeof push.key !== "string") return;
	if (push.type !== "show") return;
	event.waitUntil(
		self.registration.showNotification(push.title || "Night Shift", {
			tag: push.key,
			...(typeof push.body === "string" && push.body
				? { body: push.body }
				: {}),
			icon: "/favicon.svg",
			badge: "/favicon.svg",
			data: { path: pathOf(push), kind: push.kind, shownAt: Date.now() },
		}),
	);
});

async function open(path) {
	const url = new URL(path, self.location.origin).href;
	const windows = await self.clients.matchAll({
		type: "window",
		includeUncontrolled: true,
	});
	const tab =
		windows.find((client) => client.focused) ??
		windows.find((client) => client.visibilityState === "visible") ??
		windows[0];
	if (tab) {
		await tab.focus();
		tab.postMessage({ type: "nightshift:open", path });
		return;
	}
	await self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const path = event.notification.data?.path || "/inbox";
	event.waitUntil(open(path));
});
