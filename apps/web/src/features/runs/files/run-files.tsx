import { walkerName } from "@nightshift/client";
import { Button } from "@nightshift/ui/components/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemGroup,
	ItemMedia,
	ItemTitle,
} from "@nightshift/ui/components/item";
import { DownloadIcon, ExternalLinkIcon, FileIcon } from "lucide-react";
import { type RunDetail, type RunFiles, SERVER_URL } from "@/shared/api";
import { formatDateTime, formatSize } from "@/shared/format";
import { LocalTime } from "@/shared/time";
import { runFilePath } from "./run-file-path";

export function RunFilesList({
	run,
	files,
}: {
	run: RunDetail;
	files: RunFiles;
}) {
	if (!files.here) {
		return (
			<p className="text-xs text-muted-foreground">
				{files.removed ? (
					<>
						Removed on{" "}
						<LocalTime at={files.removed.at}>
							{formatDateTime(files.removed.at)}
						</LocalTime>
						.
					</>
				) : run.device.thisDevice ? (
					"On another computer. Open this run on the computer that ran its steps."
				) : (
					`On another computer. Open this run on ${walkerName(run.device)} to see them.`
				)}
			</p>
		);
	}

	const url = (path: string, download?: boolean) =>
		`${SERVER_URL}${runFilePath(run.id, path, download)}`;
	return (
		<div className="flex flex-col gap-2">
			<ItemGroup className="gap-1.5">
				{files.files.map((file) => (
					<Item key={file.path} variant="muted" size="sm">
						<ItemMedia variant="icon">
							<FileIcon aria-hidden="true" />
						</ItemMedia>
						<ItemContent className="min-w-0">
							<ItemTitle className="w-full min-w-0">
								<span className="truncate" title={file.path}>
									{file.path.split("/").at(-1)}
								</span>
							</ItemTitle>
							<ItemDescription className="truncate text-xs">
								{formatSize(file.size)}
								{file.path.includes("/")
									? ` · ${file.path.split("/").slice(0, -1).join("/")}`
									: null}
							</ItemDescription>
						</ItemContent>
						<ItemActions className="gap-1">
							<Button
								variant="ghost"
								size="icon-xs"
								aria-label={`Open ${file.path}`}
								nativeButton={false}
								render={
									<a href={url(file.path)} target="_blank" rel="noreferrer" />
								}
							>
								<ExternalLinkIcon aria-hidden="true" />
							</Button>
							<Button
								variant="ghost"
								size="icon-xs"
								aria-label={`Download ${file.path}`}
								nativeButton={false}
								render={<a href={url(file.path, true)} download />}
							>
								<DownloadIcon aria-hidden="true" />
							</Button>
						</ItemActions>
					</Item>
				))}
			</ItemGroup>
			{files.more ? (
				<p className="text-xs text-muted-foreground">
					This run has more files than the list shows.
				</p>
			) : null}
			{files.cleanupAt !== null ? (
				<p className="text-xs text-muted-foreground">
					Removed after{" "}
					<LocalTime at={files.cleanupAt}>
						{formatDateTime(files.cleanupAt)}
					</LocalTime>
					.
				</p>
			) : null}
		</div>
	);
}
