import type { FlowCheck, FlowIssue } from "@nightshift/flows";

export function issuesByPlace(check: FlowCheck) {
	const byNode = new Map<string, FlowIssue[]>();
	const bySection = new Map<string, FlowIssue[]>();
	const edgeErrors = new Set<string>();
	for (const issue of check.issues) {
		if (issue.nodeId) {
			const issues = byNode.get(issue.nodeId) ?? [];
			issues.push(issue);
			byNode.set(issue.nodeId, issues);
		}
		if (issue.sectionId) {
			const issues = bySection.get(issue.sectionId) ?? [];
			issues.push(issue);
			bySection.set(issue.sectionId, issues);
		}
		if (issue.edgeId && issue.severity === "error")
			edgeErrors.add(issue.edgeId);
	}
	return { byNode, bySection, edgeErrors };
}
