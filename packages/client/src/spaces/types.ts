import type { ApiOutputs } from "../api";

export type MembersOverview = ApiOutputs["members"]["list"];
export type SpaceMember = MembersOverview["members"][number];
export type PendingInvitation = MembersOverview["invitations"][number];
export type SpaceRole = SpaceMember["role"];
export type InvitationView = ApiOutputs["invitations"]["get"];
