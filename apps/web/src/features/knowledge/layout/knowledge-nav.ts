import {
	FileTextIcon,
	FolderSyncIcon,
	ListChecksIcon,
	type LucideIcon,
	MessageCircleQuestionIcon,
	NetworkIcon,
	NotebookTextIcon,
} from "lucide-react";

export const KNOWLEDGE_PAGES: readonly {
	to:
		| "/projects/$projectId/knowledge/review"
		| "/projects/$projectId/knowledge/notes"
		| "/projects/$projectId/knowledge/files"
		| "/projects/$projectId/knowledge/sources"
		| "/projects/$projectId/knowledge/questions"
		| "/projects/$projectId/knowledge/map";
	label: string;
	icon: LucideIcon;
}[] = [
	{
		to: "/projects/$projectId/knowledge/review",
		label: "Review",
		icon: ListChecksIcon,
	},
	{
		to: "/projects/$projectId/knowledge/notes",
		label: "Kept notes",
		icon: NotebookTextIcon,
	},
	{
		to: "/projects/$projectId/knowledge/files",
		label: "Files",
		icon: FileTextIcon,
	},
	{
		to: "/projects/$projectId/knowledge/sources",
		label: "Sources",
		icon: FolderSyncIcon,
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
];
