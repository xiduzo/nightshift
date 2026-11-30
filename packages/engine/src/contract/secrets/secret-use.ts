export type ProjectRef = { spaceId: string; projectId: string };

export type StepRun = ProjectRef & { runId: string };

export type SecretUse = {
	run?: StepRun;
	underOffer?: true;
};

export type SecretEnv =
	| {
			ok: true;
			env: Record<string, string>;
			fromProject?: string[];
	  }
	| ({ ok: false; missing: string[] } & NotRead);

export type NotRead = {
	unreachable?: boolean;
	projectUnreachable?: boolean;
	personalHere?: boolean;
};
