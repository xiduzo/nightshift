import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const router = { ...(await import("@tanstack/react-router")) };
const place = { pathname: "/", href: "/" };
const sent: unknown[] = [];
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => (to: unknown) => {
		sent.push(to);
		return Promise.resolve();
	},
	useRouterState: ({
		select,
	}: {
		select: (state: { location: typeof place }) => unknown;
	}) => select({ location: place }),
}));
const { cleanup, renderHook } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { accountQueries } = await import("./queries");
const { useAccessGuard } = await import("./use-access-guard");

afterEach(() => {
	cleanup();
	sent.length = 0;
	Object.assign(place, { pathname: "/", href: "/" });
});
afterAll(() => {
	globalThis.fetch = realFetch;
	mock.module("@tanstack/react-router", () => router);
});

function guard(client: InstanceType<typeof QueryClient>) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	return renderHook(() => useAccessGuard(), { wrapper });
}

test("while Night Shift has not answered who you are, the app shows that it gets ready", () => {
	const client = new QueryClient();
	expect(guard(client).result.current).toBe("loading");
});

const onThisComputer = {
	signedIn: false,
	person: null,
	version: null,
	thisComputer: true,
	hasPassword: false,
	twoFactor: {
		enabled: false,
		required: false,
		setUpNeeded: false,
		trustedBrowserDays: 30,
	},
};

test("once Night Shift answers, the app shows", () => {
	const client = new QueryClient();
	client.setQueryData(accountQueries.status().queryKey, onThisComputer);
	expect(guard(client).result.current).toBe("show");
});

test("a person who is not signed in goes to the login page, and comes back to the page they asked for", () => {
	Object.assign(place, { pathname: "/inbox", href: "/inbox?gate=g1" });
	const client = new QueryClient();
	client.setQueryData(accountQueries.status().queryKey, {
		...onThisComputer,
		thisComputer: false,
	});
	expect(guard(client).result.current).toBe("away");
	expect(sent).toEqual([
		{ to: "/login", search: { redirect: "/inbox?gate=g1" }, replace: true },
	]);
});

test("a person who may use the app stays on the page when its address changes", () => {
	Object.assign(place, { pathname: "/inbox", href: "/inbox?gate=g1" });
	const client = new QueryClient();
	client.setQueryData(accountQueries.status().queryKey, onThisComputer);
	const view = guard(client);
	Object.assign(place, { pathname: "/inbox", href: "/inbox?gate=g2" });
	view.rerender();
	expect(view.result.current).toBe("show");
	expect(sent).toEqual([]);
});
