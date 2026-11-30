import type { AgentSessionInput } from "../port";

export function readOnlyInput(input: AgentSessionInput): AgentSessionInput {
	if (!input.readOnly) return input;
	const {
		clis: _clis,
		toolsPath: _toolsPath,
		saveArtifact: _saveArtifact,
		...rest
	} = input;
	return { ...rest, permissionMode: "default" };
}
