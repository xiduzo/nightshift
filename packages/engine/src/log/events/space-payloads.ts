import type {
	KnowledgeReadFrom,
	KnowledgeUseHit,
} from "@nightshift/agents/knowledge";
import type { LearningScope } from "@nightshift/flows";
import type {
	NoteChangeKind,
	NoteChangeReason,
	StartRunInput,
} from "../../contract";

export type SpacePayloads = {
	ProjectAdded: {
		projectId: string;
		name: string;
		repoPath?: string;
		remote?: string | null;
		folder?: false;
	};
	ProjectRemoved: { projectId: string };
	ProjectRestored: { projectId: string };
	CloneAdded: { projectId: string; deviceId: string; path: string };
	DeviceJoined: {
		deviceId: string;
		name: string;
		platform: string;
		ownerId: string;
		home: boolean;
	};
	DeviceRevoked: { deviceId: string };
	DeviceOnline: { deviceId: string };
	DeviceOffline: { deviceId: string };
	MemberJoined: {
		personId: string;
		role: string;
		by: string | null;
		invitedBy?: string;
	};
	MemberRemoved: { personId: string; by: string | null };
	MemberRoleChanged: {
		personId: string;
		role: string;
		previousRole: string;
		by: string | null;
	};
	OfferMade: {
		deviceId: string;
		deviceName: string;
		profile: string;
		profileName?: string;
		permissionCap: string;
		sessionCap: number;
		by: string | null;
	};
	OfferWithdrawn: { deviceId: string; profile: string; by: string | null };
	ProjectRenamed: { projectId: string; name: string };
	ProjectMoved: { projectId: string; from: string; to: string };
	WorktreeRemoved: {
		projectId: string;
		runId: string;
		worktreePath: string | null;
		branches: string[];
		kept?: string[];
		expired?: string[];
	};
	KnowledgeSearched: {
		projectId: string;
		query: string;
		hits: KnowledgeUseHit[];
		via: KnowledgeVia;
	};
	KnowledgeRead: {
		projectId: string;
		path: string;
		found: boolean;
		via: KnowledgeVia;
		from?: KnowledgeReadFrom;
		way?: "file";
	};
	KnowledgeNotesGiven: {
		projectId: string;
		notes: string[];
		leftOut: number;
		flow?: string;
		node?: string;
	};
	KnowledgeNotesJudged: {
		projectId: string;
		helped: string[];
		wrong: string[];
		flow?: string;
		node?: string;
	};
	KnowledgeNoteChanged: {
		projectId: string;
		note: string;
		change: NoteChangeKind;
		noteScope: LearningScope;
		file: string;
		reason?: NoteChangeReason;
	};
	KnowledgeTidied: {
		projectId: string;
		first: boolean;
		retired: number;
		tried: number;
		waits: number;
		restored?: number;
		folded?: number;
	};
	ScheduleFired: {
		projectId: string;
		scheduleId: string;
		at: number;
		runId: string | null;
		error: string | null;
	};
	ScheduleSkipped: {
		projectId: string;
		scheduleId: string;
		at: number;
		reason: string;
		runId: string | null;
	};
	ScheduleHeld: {
		projectId: string;
		scheduleId: string;
		at: number;
		holdId: string;
	};
	StartHeld: {
		holdId: string;
		projectId: string;
		walkerId: string;
		input: StartRunInput;
		startedBy: string | null;
		trigger: {
			kind: "schedule" | "webhook";
			scheduleId: string;
			at: number;
		} | null;
		at: number;
		startAt: number;
		latest: number;
		share: number;
	};
	HeldStartMoved: {
		holdId: string;
		projectId: string;
		startAt: number;
		share: number;
	};
	HeldStartEnded: {
		holdId: string;
		projectId: string;
		how: "time" | "person" | "cancelled";
		runId: string | null;
		error: string | null;
	};
	WebhookReceived: {
		projectId: string;
		scheduleId: string;
		at: number;
		result: "accepted" | "filtered";
		runId: string | null;
		woke: number;
		signal?: {
			name: string;
			key: string | null;
			otherKey: number;
			noRule: number;
			elsewhere: number;
			gone: number;
			failed: number;
		} | null;
		error: string | null;
	};
};

export type KnowledgeVia = "step" | "mcp";
