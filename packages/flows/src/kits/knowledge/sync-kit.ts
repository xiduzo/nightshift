import type { FlowInput } from "../../flow";
import { KNOWLEDGE_OWN_FOLDERS, KNOWLEDGE_OWN_FOLDERS_WORDS } from "./layout";

export const KNOWLEDGE_FOLDER_INPUT = "folder";

const KNOWLEDGE_DEST = `set -e
if [ -z "$NS_KNOWLEDGE" ]; then echo "Run this kit in a flow: the step gets the project's knowledge folder there." >&2; exit 2; fi
folder="{{folder}}"
case "$folder" in
	""|/*|..|../*|*/..|*/../*|${KNOWLEDGE_OWN_FOLDERS.flatMap((name) => [name, `${name}/*`]).join("|")}) echo "Choose a folder inside the knowledge folder, for example docs. ${KNOWLEDGE_OWN_FOLDERS_WORDS}" >&2; exit 2 ;;
esac
dest="$NS_KNOWLEDGE/$folder"`;

type KitInput = NonNullable<FlowInput["inputs"]>[number];

type SourceProgram = { name: string; why?: string };

type SyncStop = {
	outcome: string;
	code: number;
	end: string;
	message: string;
};

type SyncStep =
	| {
			script: string;
			secrets?: readonly string[];
			data?: Readonly<Record<string, string>>;
			stops?: readonly SyncStop[];
			agent?: never;
	  }
	| {
			agent: string;
			script?: never;
			secrets?: never;
			data?: never;
			stops?: never;
	  };

type SourceEvery = "day" | "week";

type SyncSource<Name extends string, Input extends string> = SyncStep & {
	name: Name;
	label: string;
	blurb: string;
	flowName: string;
	main: NoInfer<Input>;
	lines: readonly NoInfer<Input>[];
	switches?: Readonly<
		Partial<Record<NoInfer<Input>, readonly NoInfer<Input>[]>>
	>;
	local?: true;
	needsFolder?: true;
	more?: true;
	programs: readonly SourceProgram[];
	description: string;
	inputs: readonly (KitInput & { name: Input })[];
	folder: string;
	stepLabel: string;
	every?: SourceEvery;
	messages: {
		synced: string;
		syncedMore?: string;
		notSynced: string;
	};
};

export type SourceKind<Kit extends string> = {
	kit: Kit;
	label: string;
	blurb: string;
	flowName: string;
	main: string;
	lines: readonly string[];
	switches: Readonly<Record<string, readonly string[]>>;
	local: boolean;
	needsFolder: boolean;
	more: boolean;
	programs: readonly string[];
	every: SourceEvery | null;
	byAgent: boolean;
};

type SyncKit<Name extends string> = {
	kit: `kit:knowledge/${Name}`;
	flow: FlowInput;
	kind: SourceKind<`kit:knowledge/${Name}`>;
};

function reportFiles(data: Readonly<Record<string, string>>): string {
	const names = Object.keys(data);
	const format = names.map((name) => `, "${name}": "%s"`).join("");
	const values = names.map((name) => ` "${data[name]}"`).join("");
	return `files=$(find "$dest" -type f -not -path '*/.git/*' | wc -l | tr -d ' ')
printf '{"files": %s${format}}' "$files"${values} > "$NS_OUTPUT"`;
}

const AGENT_SYNC_OUTPUT = {
	type: "object",
	properties: {
		files: {
			type: "integer",
			description: "How many files the folder holds now.",
		},
		missed: {
			type: "string",
			description:
				"What you could not reach, and why. Empty when you reached everything.",
		},
	},
	required: ["files", "missed"],
};

function syncNode<Name extends string, Input extends string>(
	source: SyncSource<Name, Input>,
) {
	const base = {
		id: "sync",
		label: source.stepLabel,
		position: { x: 0, y: 0 },
	};
	if (source.agent !== undefined) {
		return {
			...base,
			type: "agent" as const,
			prompt: source.agent,
			knowledge: true,
			output: AGENT_SYNC_OUTPUT,
		};
	}
	const stops = source.stops ?? [];
	return {
		...base,
		type: "command" as const,
		...(source.secrets ? { secrets: [...source.secrets] } : {}),
		command: [
			KNOWLEDGE_DEST,
			...source.programs.flatMap(programCheck),
			source.script,
			reportFiles(source.data ?? {}),
		].join("\n"),
		exits: [
			{ name: "synced", code: 0, color: "green" as const },
			...stops.map((stop) => ({
				name: stop.outcome,
				code: stop.code,
				color: "orange" as const,
			})),
			{ name: "fail", color: "red" as const },
		],
	};
}

function programCheck({ name, why }: SourceProgram): string[] {
	if (why === undefined) return [];
	return [
		`if ! command -v ${name} >/dev/null; then echo "Install ${name}: ${why}." >&2; exit 2; fi`,
	];
}

export function defineSyncKit<
	const Name extends string,
	const Input extends string,
>(source: SyncSource<Name, Input>): SyncKit<Name> {
	const kit = `kit:knowledge/${source.name}` as const;
	const stops = source.stops ?? [];
	const byAgent = source.agent !== undefined;
	const { synced, syncedMore = "", notSynced } = source.messages;
	return {
		kit,
		kind: {
			kit,
			label: source.label,
			blurb: source.blurb,
			flowName: source.flowName,
			main: source.main,
			lines: source.lines,
			switches: (source.switches ?? {}) as Readonly<
				Record<string, readonly string[]>
			>,
			local: source.local ?? false,
			needsFolder: source.needsFolder ?? false,
			more: source.more ?? false,
			programs: source.programs.map((program) => program.name),
			every: source.every ?? null,
			byAgent,
		},
		flow: {
			version: 9,
			description: source.description,
			inputs: [
				...source.inputs,
				{
					name: KNOWLEDGE_FOLDER_INPUT,
					label: "Folder in the knowledge",
					type: "text",
					description: `The folder in the project's knowledge that this sync fills, for example ${source.folder}. Give each sync its own folder.`,
					default: source.folder,
				},
			],
			start: "sync",
			outputs: [
				{
					name: "files",
					value: "{{sync.data.files}}",
					description: "How many files the folder has now.",
				},
			],
			nodes: [
				syncNode(source),
				{
					id: "synced",
					type: "end",
					position: { x: 300, y: -60 },
					status: "done",
					message: `${synced}: {{sync.data.files}} files${syncedMore}`,
				},
				{
					id: "not_synced",
					type: "end",
					position: { x: 300, y: 60 },
					status: "failed",
					message: notSynced,
				},
				...stops.map((stop, index) => ({
					id: stop.end,
					type: "end" as const,
					position: { x: 300, y: 180 + index * 120 },
					status: "failed" as const,
					message: stop.message,
				})),
			],
			edges: [
				{
					id: "sync-synced",
					from: "sync",
					outcome: byAgent ? "pass" : "synced",
					to: "synced",
				},
				{ id: "sync-fail", from: "sync", outcome: "fail", to: "not_synced" },
				...(byAgent
					? [
							{
								id: "sync-needs-input",
								from: "sync",
								outcome: "needs-input",
								to: "not_synced",
							},
						]
					: []),
				...stops.map((stop) => ({
					id: `sync-${stop.outcome}`,
					from: "sync",
					outcome: stop.outcome,
					to: stop.end,
				})),
			],
		},
	};
}
