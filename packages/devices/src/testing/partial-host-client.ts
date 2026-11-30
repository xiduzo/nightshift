import type { HostClient } from "../contract";

export type PartialHostClient = {
	[Group in keyof HostClient]?: Partial<HostClient[Group]>;
};

export function partialHostClient(procedures: PartialHostClient): HostClient {
	const group = (name: string) =>
		new Proxy(
			{},
			{
				get(_, procedure) {
					const given = (
						procedures as Record<string, Record<string | symbol, unknown>>
					)[name]?.[procedure];
					return (
						given ??
						(() =>
							Promise.reject(
								new Error(
									`This test Host does not serve ${name}.${String(procedure)}.`,
								),
							))
					);
				},
			},
		);
	return new Proxy({} as HostClient, {
		get: (_, name) => (name === "then" ? undefined : group(String(name))),
	});
}
