import type { ToolLaunchers } from "../../../device";
import type { CliTool } from "../../../settings";
import type { SpaceFlowReader } from "../domain/flow-use";
import type { Asker } from "../domain/secret-users";

/** @filledBy daemon */
export type ThisDevice = { readonly id: string };

/** @filledBy daemon */
export type SpaceViews = { open(at: Asker): SpaceFlowReader };

/** @filledBy engine/device */
export type ToolSignIns = Pick<ToolLaunchers, "signedInAt">;

/** @filledBy engine/device */
export type ToolLogins = {
	references(login: NonNullable<CliTool["login"]>): string[];
};
