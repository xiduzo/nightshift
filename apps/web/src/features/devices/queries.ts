import {
	createDeviceQueries,
	createOfferQueries,
	createRunQueries,
	createSettingsQueries,
} from "@nightshift/client";

import { orpc } from "@/shared/api";

export const settingsQueries = createSettingsQueries(orpc);

export const settingsMutations = {
	save: settingsQueries.save,
};

export const deviceQueries = createDeviceQueries(orpc);

export const deviceMutations = {
	review: orpc.devices.review.mutationOptions,
	approve: orpc.devices.approve.mutationOptions,
	deny: orpc.devices.deny.mutationOptions,
	revoke: orpc.devices.revoke.mutationOptions,
	forget: orpc.devices.forget.mutationOptions,
	removePhone: orpc.devices.removePhone.mutationOptions,
};

export const offerQueries = createOfferQueries(orpc);

export const runQueries = createRunQueries(orpc);

export const mergeQueries = {
	pending: () => orpc.devices.merge.pending.queryOptions(),
	preview: (join: readonly string[]) =>
		orpc.devices.merge.preview.queryOptions({ input: { join: [...join] } }),
	run: () => orpc.devices.merge.run.mutationOptions(),
};

export const leaveMutation = () => orpc.devices.leave.mutationOptions();
