import type { DeviceKeyPermission } from "@nightshift/auth";
import type { RefusalKind } from "@nightshift/refusal";
import { oc } from "@orpc/contract";
import { z } from "zod";
import { versionRefusalSchema } from "../version";
import { exact } from "./described";
import { type RefusalCode, refusalCodeSchema } from "./refusal-code";

export type HostProcedureMeta = { key?: DeviceKeyPermission };

export const NOT_A_HOST =
	"This computer does not accept devices. Turn on Be a Host on its Devices page.";

export const deviceId = z.string().regex(/^[\w-]{1,64}$/);

export const refusalDataSchema = exact<{
	kind: RefusalKind;
	code?: RefusalCode;
}>()(
	z.object({
		kind: z.enum([
			"invalid",
			"signed-out",
			"forbidden",
			"not-found",
			"conflict",
			"unavailable",
		]),
		code: refusalCodeSchema.optional(),
	}),
);

export const keyRefusalSchema = z.object({ hostId: deviceId });

export const procedure = oc.$meta<HostProcedureMeta>({}).errors({
	UNAUTHORIZED: { status: 401, data: keyRefusalSchema.optional() },
	FORBIDDEN: { status: 403, data: keyRefusalSchema.optional() },
	CONFLICT: { status: 409 },
	BAD_REQUEST: { status: 400, data: refusalDataSchema.optional() },
	HOST_UNREACHABLE: { status: 503, data: versionRefusalSchema.optional() },
});
export const sync = procedure.meta({ key: "sync" });
export const archive = procedure.meta({ key: "archive" });
export const relay = procedure.meta({ key: "relay" });

export const machineFingerprintSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const deviceName = z.string().trim().min(1).max(64);
