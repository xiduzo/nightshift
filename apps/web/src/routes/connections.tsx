import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/connections")({
	beforeLoad: () => {
		throw redirect({
			to: "/settings",
			search: { section: "tools" },
			replace: true,
		});
	},
});
