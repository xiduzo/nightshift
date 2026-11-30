import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/projects/$projectId/schedules")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/projects/$projectId/flows",
			params: { projectId: params.projectId },
			replace: true,
		});
	},
});
