import type { FlowNode, FlowNodeType } from "@nightshift/flows";

import type { NodeKind } from "../context";
import { AGENT } from "./agent";
import { CALL, END, JOIN } from "./compose";
import { DECISION } from "./decide";
import { COMMAND, TOOL, WEB_REQUEST } from "./do";
import { LEASE, SERVICE, WAIT } from "./hold";
import { CONVERT, SINCE_LAST_RUN, VALUE } from "./shape";

type KindOf<T extends FlowNodeType> = NodeKind<Extract<FlowNode, { type: T }>>;

export const NODE_KINDS: { readonly [T in FlowNodeType]: KindOf<T> } = {
	agent: AGENT,
	command: COMMAND,
	tool: TOOL,
	decision: DECISION,
	value: VALUE,
	wait: WAIT,
	call: CALL,
	end: END,
	join: JOIN,
	lease: LEASE,
	service: SERVICE,
	"since-last-run": SINCE_LAST_RUN,
	convert: CONVERT,
	"web-request": WEB_REQUEST,
};

export function kindOf(node: FlowNode): NodeKind {
	return NODE_KINDS[node.type] as unknown as NodeKind;
}

export function kindOfType(type: FlowNodeType): NodeKind {
	return NODE_KINDS[type] as unknown as NodeKind;
}
