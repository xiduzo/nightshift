import type {
	Branches,
	GitHubAccess,
	GitHubRepo,
	GitInstall,
	ProjectRuns,
	ProjectSecretName,
} from "@nightshift/engine";
import type {
	GitHubClone,
	Project,
	ProjectCopy,
	ProjectReadiness,
} from "@nightshift/engine/projects";
import { z } from "zod";

import { exact } from "../output";
import { runStatusSchema } from "../runs";

export const projectSchema = exact<Project>()(
	z.object({
		id: z.string(),
		name: z.string(),
		repoPath: z.string().nullable(),
		remote: z.string().nullable(),
		folder: z.boolean(),
		createdAt: z.number(),
		clones: z.array(
			z.object({
				deviceId: z.string(),
				deviceName: z.string().nullable(),
				thisDevice: z.boolean(),
			}),
		),
	}),
);

const projectRunsSchema = exact<ProjectRuns>()(
	z.object({
		total: z.number(),
		statuses: z.partialRecord(runStatusSchema, z.number()),
		tests: z.partialRecord(runStatusSchema, z.number()).optional(),
		last: z
			.object({ id: z.string(), title: z.string(), createdAt: z.number() })
			.nullable(),
		nextWakeAt: z.number().nullable(),
		nights: z.array(
			z.object({
				nights: z.literal([7, 30, 90]),
				total: z.number(),
				statuses: z.partialRecord(runStatusSchema, z.number()),
			}),
		),
	}),
);

export const listedProjectSchema = exact<Project & { runs: ProjectRuns }>()(
	projectSchema.extend({ runs: projectRunsSchema }),
);

export const branchesSchema = exact<Branches>()(
	z.object({
		current: z.string().nullable(),
		local: z.array(z.string()),
		remote: z.array(z.string()),
	}),
);

export const projectReadinessSchema = exact<ProjectReadiness>()(
	z.object({
		path: z.string(),
		ready: z.boolean(),
		topLevel: z.string().nullable(),
		needsIdentity: z.boolean(),
		steps: z.array(
			z.object({
				id: z.enum(["git", "folder", "commit", "identity", "tools"]),
				status: z.enum(["ok", "failed", "skipped"]),
				problem: z.string().nullable(),
				fix: z
					.enum([
						"install-git",
						"use-top-folder",
						"set-up-git",
						"install-tools",
					])
					.nullable(),
			}),
		),
		toolsInstall: z
			.union([
				z.object({ kind: z.literal("command"), command: z.string() }),
				z.object({ kind: z.literal("manual"), url: z.string() }),
			])
			.nullable(),
	}),
);

export const projectSourcesSchema = exact<{
	folderPicker: boolean;
	gitHub: GitHubAccess;
}>()(
	z.object({
		folderPicker: z.boolean(),
		gitHub: z.enum(["missing", "signed-out", "signed-in"]),
	}),
);

export const gitHubRepoSchema = exact<GitHubRepo>()(
	z.object({
		name: z.string(),
		description: z.string().nullable(),
		private: z.boolean(),
	}),
);

export const gitHubCloneSchema = exact<GitHubClone>()(
	z.discriminatedUnion("state", [
		z.object({ state: z.literal("cloning"), repo: z.string() }),
		z.object({
			state: z.literal("done"),
			repo: z.string(),
			path: z.string(),
			reused: z.boolean(),
		}),
		z.object({
			state: z.literal("failed"),
			repo: z.string(),
			problem: z.string(),
		}),
	]),
);

export const projectCopySchema = exact<ProjectCopy>()(
	z.object({
		projectId: z.string(),
		state: z.enum(["copying", "failed"]),
		problem: z.string().nullable(),
	}),
);

export const gitInstallSchema = exact<GitInstall>()(
	z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("started") }),
		z.object({ kind: z.literal("command"), command: z.string() }),
		z.object({ kind: z.literal("manual"), url: z.string() }),
	]),
);

const projectSecretSchema = exact<ProjectSecretName>()(
	z.object({
		name: z.string(),
		setAt: z.number(),
		setBy: z.object({ id: z.string(), name: z.string() }).nullable(),
	}),
);

export const projectSecretListSchema = z.object({
	secrets: z.array(
		projectSecretSchema.extend({
			flows: z.array(z.string()),
			tools: z.array(z.string()),
			webhooks: z.array(z.string()),
		}),
	),
	available: z.boolean(),
	canChange: z.boolean(),
});
