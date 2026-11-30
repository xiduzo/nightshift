import type { SecretSource } from "../../../../secrets";
import type { ConnectionSecrets } from "../../application/ports";

export type SecretAnswers = {
	values?: Record<string, string>;
	sources?: Record<string, SecretSource>;
	unreachable?: boolean;
	projectUnreachable?: boolean;
	personalHere?: boolean;
};

export function inMemoryConnectionSecrets(answers: SecretAnswers = {}) {
	const resolved: string[][] = [];
	const noted: string[][] = [];
	const twin = {
		async resolveSecrets(request: { names: Iterable<string> }) {
			const names = [...request.names];
			resolved.push(names);
			const vars: Record<string, string | undefined> = {};
			for (const name of names) vars[name] = answers.values?.[name];
			return {
				vars,
				fromProject: new Set<string>(),
				unreachable: answers.unreachable ?? false,
				projectUnreachable: answers.projectUnreachable ?? false,
				personalHere: answers.personalHere ?? false,
			};
		},
		noteSecretUse(names: Iterable<string>) {
			noted.push([...names]);
		},
		secretSource: (name: string): SecretSource =>
			answers.sources?.[name] ??
			(answers.values?.[name] === undefined ? "missing" : "keychain"),
		resolved,
		noted,
	};
	return twin satisfies ConnectionSecrets;
}
