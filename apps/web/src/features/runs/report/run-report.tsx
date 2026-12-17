import { Button } from "@nightshift/ui/components/button";
import { ButtonGroup } from "@nightshift/ui/components/button-group";
import {
	Card,
	CardAction,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { CopyIcon, DownloadIcon, FileTextIcon } from "lucide-react";
import { toast } from "sonner";
import { Markdown } from "@/shared/markdown";

export function RunReport({
	text,
	cut,
	fileName,
	bare = false,
}: {
	text: string;
	cut: boolean;
	fileName: string;
	bare?: boolean;
}) {
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			toast.success("Copied the report as Markdown.");
		} catch {
			toast.error("Could not copy. Allow this page to use the clipboard.");
		}
	};
	const download = () => {
		const url = URL.createObjectURL(
			new Blob([text], { type: "text/markdown;charset=utf-8" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = fileName;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	};

	const actions = (
		<ButtonGroup>
			<Button variant="outline" size="xs" onClick={() => void copy()}>
				<CopyIcon data-icon="inline-start" />
				Copy
			</Button>
			<Button variant="outline" size="xs" onClick={download}>
				<DownloadIcon data-icon="inline-start" />
				Download
			</Button>
		</ButtonGroup>
	);
	const note = cut ? "Night Shift kept the first 64 KB of this report." : null;

	if (bare) {
		return (
			<div className="flex flex-col gap-3">
				{actions}
				<Markdown text={text} className="max-w-none text-sm" />
				{note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
			</div>
		);
	}

	return (
		<Card size="sm">
			<CardHeader>
				<CardTitle className="flex items-center gap-2 [&>svg]:size-4 [&>svg]:text-muted-foreground">
					<FileTextIcon aria-hidden="true" />
					Report
				</CardTitle>
				<CardAction>{actions}</CardAction>
			</CardHeader>
			<CardContent>
				<Markdown text={text} className="max-w-none" />
			</CardContent>
			{note ? (
				<CardFooter className="text-xs text-muted-foreground">
					{note}
				</CardFooter>
			) : null}
		</Card>
	);
}
