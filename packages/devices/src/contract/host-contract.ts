import type { ContractRouterClient } from "@orpc/contract";
import { archiveProcedures } from "./archive";
import { linkProcedures, pairingProcedures } from "./links";
import {
	personalSecretProcedures,
	projectSecretProcedures,
	spaceSecretProcedures,
} from "./secrets";
import { leaseProcedures, syncProcedures } from "./sync";
import { workProcedures } from "./work";

export const hostContract = {
	link: linkProcedures,
	pairing: pairingProcedures,
	sync: syncProcedures,
	leases: leaseProcedures,
	archive: archiveProcedures,
	secrets: personalSecretProcedures,
	projectSecrets: projectSecretProcedures,
	spaceSecrets: spaceSecretProcedures,
	devices: workProcedures,
};

export type HostClient = ContractRouterClient<typeof hostContract>;
