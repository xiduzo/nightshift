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

const byName = new Intl.Collator().compare;

export function folderTree(paths: readonly string[]): FolderNode {
	const root: FolderNode = { name: "", path: "", count: 0, children: [] };
	const childrenOf = new Map<FolderNode, Map<string, FolderNode>>();
	for (const path of paths) {
		root.count += 1;
		const parts = path.split("/");
		const folders =
			parts.length === 2 && parts[0] === "" ? 0 : parts.length - 1;
		let at = root;
		for (let depth = 0; depth < folders; depth++) {
			const part = parts[depth] ?? "";
			let named = childrenOf.get(at);
			if (!named) {
				named = new Map();
				childrenOf.set(at, named);
			}
			let next = named.get(part);
			if (!next) {
				next = {
					name: part,
					path: at.path === "" ? part : `${at.path}/${part}`,
					count: 0,
					children: [],
				};
				named.set(part, next);
				at.children.push(next);
			}
			next.count += 1;
			at = next;
		}
	}
	for (const node of childrenOf.keys())
		node.children.sort((a, b) => byName(a.name, b.name));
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
