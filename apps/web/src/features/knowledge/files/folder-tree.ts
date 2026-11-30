export type FolderNode = {
	name: string;
	path: string;
	count: number;
	children: FolderNode[];
};

export function folderOf(path: string): string {
	return path.split("/").slice(0, -1).join("/");
}

export function fileNameOf(path: string): string {
	return path.split("/").pop() ?? path;
}

export function isInFolder(path: string, folder: string): boolean {
	return folder === "" || path.startsWith(`${folder}/`);
}

export function folderTree(paths: readonly string[]): FolderNode {
	const root: FolderNode = { name: "", path: "", count: 0, children: [] };
	for (const path of paths) {
		root.count += 1;
		const folder = folderOf(path);
		let at = root;
		for (const part of folder === "" ? [] : folder.split("/")) {
			const inner = at.path === "" ? part : `${at.path}/${part}`;
			let next = at.children.find((child) => child.path === inner);
			if (!next) {
				next = { name: part, path: inner, count: 0, children: [] };
				at.children.push(next);
				at.children.sort((a, b) => a.name.localeCompare(b.name));
			}
			next.count += 1;
			at = next;
		}
	}
	return root;
}

export function folderTrail(folder: string): { name: string; path: string }[] {
	if (folder === "") return [];
	const parts = folder.split("/");
	return parts.map((name, index) => ({
		name,
		path: parts.slice(0, index + 1).join("/"),
	}));
}
