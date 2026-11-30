import {
	FileTextIcon,
	ListChecksIcon,
	type LucideIcon,
	MessageCircleQuestionIcon,
	NetworkIcon,
	NotebookTextIcon,
	ScanSearchIcon,
	Settings2Icon,
	SparklesIcon,
} from "lucide-react";

type KnowledgePage = {
	to:
		| "/projects/$projectId/knowledge"
		| "/projects/$projectId/knowledge/settings"
		| "/projects/$projectId/knowledge/notes"
		| "/projects/$projectId/knowledge/files"
		| "/projects/$projectId/knowledge/questions"
		| "/projects/$projectId/knowledge/map"
		| "/projects/$projectId/knowledge/review";
	label: string;
	icon: LucideIcon;
};

export const INSIDE_PAGES: readonly KnowledgePage[] = [
	{
		to: "/projects/$projectId/knowledge/notes",
		label: "Notes",
		icon: NotebookTextIcon,
	},
	{
		to: "/projects/$projectId/knowledge/files",
		label: "Files",
		icon: FileTextIcon,
	},
	{
		to: "/projects/$projectId/knowledge/questions",
		label: "Questions",
		icon: MessageCircleQuestionIcon,
	},
	{
		to: "/projects/$projectId/knowledge/map",
		label: "Map",
		icon: NetworkIcon,
	},
	{
		to: "/projects/$projectId/knowledge/review",
		label: "Review",
		icon: ListChecksIcon,
	},
];

export const LOOK_INSIDE = "Look inside";

export const KNOWLEDGE_PAGES: readonly KnowledgePage[] = [
	{
		to: "/projects/$projectId/knowledge",
		label: "Overview",
		icon: SparklesIcon,
	},
	{
		to: "/projects/$projectId/knowledge/settings",
		label: "Settings",
		icon: Settings2Icon,
	},
	{
		to: "/projects/$projectId/knowledge/notes",
		label: LOOK_INSIDE,
		icon: ScanSearchIcon,
	},
];
