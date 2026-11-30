import { hostRouter } from "@nightshift/devices";

import { o } from "../procedures";
import { hostPhones } from "./phones";

export const hostPeer = o
	.use(({ context, next }) =>
		next({ context: { phones: hostPhones(context.notifications) } }),
	)
	.router(hostRouter);
