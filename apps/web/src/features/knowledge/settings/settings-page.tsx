import { KnowledgeSection } from "../layout";
import { KnowledgeSources } from "../sources";
import { LearningModeSetting } from "./learning-mode";

export function KnowledgeSettingsPage() {
	return (
		<KnowledgeSection
			title="Settings"
			description="How Night Shift learns, and where your files come from."
		>
			<div className="flex flex-col gap-10">
				<LearningModeSetting />
				<KnowledgeSources />
			</div>
		</KnowledgeSection>
	);
}
