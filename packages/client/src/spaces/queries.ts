import type { ApiQueryUtils } from "../api";

export function createSpaceQueries(orpc: ApiQueryUtils) {
	return {
		list: () => orpc.spaces.list.queryOptions(),
		members: () => orpc.members.list.queryOptions(),
		invitation: (invitationId: string) =>
			orpc.invitations.get.queryOptions({ input: { invitationId } }),
		setUsage: () => orpc.spaces.setUsage.mutationOptions(),
	};
}
