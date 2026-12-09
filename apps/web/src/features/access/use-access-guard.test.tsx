import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => () => Promise.resolve(),
}));
const { cleanup, renderHook } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { accountQueries } = await import("./queries");
const { useAccessGuard } = await import("./use-access-guard");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
});

function guard(client: InstanceType<typeof QueryClient>) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	return renderHook(() => useAccessGuard("/", "/"), { wrapper });
}

test("while Night Shift has not answered who you are, the app shows that it gets ready", () => {
	const client = new QueryClient();
	expect(guard(client).result.current).toBe("loading");
});

test("once Night Shift answers, the app shows", () => {
	const client = new QueryClient();
	client.setQueryData(accountQueries.status().queryKey, {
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
	});
	expect(guard(client).result.current).toBe("show");
});
