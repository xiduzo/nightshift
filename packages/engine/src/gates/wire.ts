import type { Access } from "../access";
import { askAnswerProblem } from "../graph";
import { inboxOrder } from "../read";
import type { Walk } from "../runs";
import {
	type AuthMemberSpacesDeps,
	authMemberSpaces,
} from "./adapters/out/auth-member-spaces";
import { answerGate } from "./application/answer-gate";
import { listAnsweredGates } from "./application/list-answered-gates";
import { listAnsweredInbox } from "./application/list-answered-inbox";
import { listInbox } from "./application/list-inbox";
import { listOpenGates } from "./application/list-open-gates";
import type { AnswerFiles, GateLists } from "./application/ports";

export type GatesDeps = {
	access: Pick<Access, "openRun" | "openSpace">;
	walk: Pick<Walk, "facts" | "turns" | "walkers">;
	members: AuthMemberSpacesDeps;
	gates: GateLists;
	files: AnswerFiles;
	now(): number;
};

export type Gates = {
	answerGate: ReturnType<typeof answerGate>;
	listOpenGates: ReturnType<typeof listOpenGates>;
	listAnsweredGates: ReturnType<typeof listAnsweredGates>;
	listInbox: ReturnType<typeof listInbox>;
	listAnsweredInbox: ReturnType<typeof listAnsweredInbox>;
};

export function wireGates(deps: GatesDeps): Gates {
	const { access, walk, gates, now } = deps;
	const spaces = authMemberSpaces(deps.members);
	return {
		answerGate: answerGate({
			openRun: access.openRun,
			facts: walk.facts,
			turns: walk.turns,
			walkers: walk.walkers,
			gates,
			files: deps.files,
			askProblem: askAnswerProblem,
		}),
		listOpenGates: listOpenGates({ openSpace: access.openSpace, gates }),
		listAnsweredGates: listAnsweredGates({
			openSpace: access.openSpace,
			gates,
		}),
		listInbox: listInbox({ spaces, gates, inboxOrder }),
		listAnsweredInbox: listAnsweredInbox({ spaces, gates, now }),
	};
}
