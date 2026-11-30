import { DAY_MS } from "@nightshift/time";
import { keyName, newKeyPermissions } from "../domain/device-keys";
import type { KeyIssuer } from "./ports";
import type { RevokeKeys } from "./revoke-keys";

export type IssueKeyPorts = {
	keyIssuer: KeyIssuer;
	idleDays: () => number;
	revokeKeys: (request: RevokeKeys) => Promise<void>;
};

export type IssueKey = {
	personId: string;
	deviceId: string;
	deviceName: string;
};

export const issueKey =
	(ports: IssueKeyPorts) =>
	async (request: IssueKey): Promise<{ key: string; keyId: string }> => {
		await ports.revokeKeys({ deviceId: request.deviceId });
		return ports.keyIssuer.create({
			personId: request.personId,
			name: keyName(request.deviceName),
			deviceId: request.deviceId,
			permissions: newKeyPermissions(),
			expiresIn: Math.round((ports.idleDays() * DAY_MS) / 1000),
		});
	};
