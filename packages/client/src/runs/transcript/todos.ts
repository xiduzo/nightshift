import { isRecord } from "@nightshift/flows";
import {
	type AgentToolCall,
	jsonResult,
	stringField,
	toolName,
} from "./tool-input";

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled";

export type Todo = {
	content: string;
	status: TodoStatus;
	activeForm?: string;
};

const STATUSES: ReadonlySet<string> = new Set([
	"pending",
	"in_progress",
	"completed",
	"cancelled",
]);

const TODO_WRITE = new Set(["todowrite", "todo_write"]);
const TODO_LIST = "todo_list";

function todoOf(value: unknown): Todo | undefined {
	if (!isRecord(value)) return undefined;
	const content = stringField(value, ["content", "text", "step"])?.trim();
	if (!content) return undefined;
	const raw = value.status;
	const status: TodoStatus =
		typeof raw === "string" && STATUSES.has(raw)
			? (raw as TodoStatus)
			: value.completed === true
				? "completed"
				: "pending";
	const activeForm = stringField(value, ["activeForm"])?.trim();
	return activeForm ? { content, status, activeForm } : { content, status };
}

function todosOf(list: unknown): Todo[] | undefined {
	if (!Array.isArray(list)) return undefined;
	return list.flatMap((value) => {
		const todo = todoOf(value);
		return todo ? [todo] : [];
	});
}

function listOf(call: AgentToolCall): Todo[] | undefined {
	const name = toolName(call.name);
	if (TODO_WRITE.has(name)) {
		return isRecord(call.input) ? todosOf(call.input.todos) : undefined;
	}
	if (name === TODO_LIST) {
		const answer = jsonResult(call.result);
		if (isRecord(answer) && Array.isArray(answer.items)) {
			return todosOf(answer.items);
		}
		return isRecord(call.input) ? todosOf(call.input.items) : undefined;
	}
	return undefined;
}

export function stepTodos(calls: readonly AgentToolCall[]): Todo[] | undefined {
	let latest: Todo[] | undefined;
	for (const call of calls) {
		latest = listOf(call) ?? latest;
	}
	return latest && latest.length > 0 ? latest : undefined;
}
