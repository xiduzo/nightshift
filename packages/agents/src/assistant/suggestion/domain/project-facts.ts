export type ProjectFacts = {
	packageManager: string | null;
	scripts: Record<string, string>;
	taskFiles: string[];
};
