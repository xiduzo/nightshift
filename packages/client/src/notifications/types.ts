import type { ApiInputs, ApiOutputs } from "../api";

export type NotificationItem =
	ApiOutputs["notifications"]["watch"] extends AsyncIterable<infer Item>
		? Item
		: never;

export type NotificationSettings =
	ApiOutputs["notifications"]["settings"]["get"];

export type NotificationSettingsPatch =
	ApiInputs["notifications"]["settings"]["save"];

export type NotificationScreen =
	ApiOutputs["notifications"]["targets"]["list"][number];
