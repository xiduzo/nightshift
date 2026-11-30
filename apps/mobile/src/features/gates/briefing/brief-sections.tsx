import { type BriefView, WRITTEN_BY_NIGHT_SHIFT } from "@nightshift/client";
import { ThumbsUp } from "lucide-react-native";
import { Markdown } from "@/shared/markdown";
import {
	NativeCustomRow,
	NativeSection,
	NativeTextRow,
} from "@/shared/native-list";
import { isInlineMarkdown } from "./gate-view";

export function MarkdownRow({ text }: { text: string }) {
	if (isInlineMarkdown(text)) return <NativeTextRow text={text} />;
	return (
		<NativeCustomRow>
			<Markdown text={text} className="text-sm" />
		</NativeCustomRow>
	);
}

export function BriefSections({ brief }: { brief: BriefView }) {
	const { situation, background, recommendation } = brief;
	return (
		<>
			{situation ? (
				<NativeSection
					title="Situation"
					footer={situation.byModel ? WRITTEN_BY_NIGHT_SHIFT : undefined}
				>
					<MarkdownRow text={situation.text} />
				</NativeSection>
			) : null}
			{background ? (
				<NativeSection
					title="Background"
					footer={background.byModel ? WRITTEN_BY_NIGHT_SHIFT : undefined}
				>
					{background.items.map((item, index) => (
						<NativeTextRow
							key={`${item.text}:${index}`}
							text={item.text}
							note={item.source ?? undefined}
						/>
					))}
				</NativeSection>
			) : null}
			{recommendation ? (
				<NativeSection
					title="Recommendation"
					footer={recommendation.byModel ? WRITTEN_BY_NIGHT_SHIFT : undefined}
				>
					<NativeTextRow
						icon={{ sf: "hand.thumbsup", lucide: ThumbsUp }}
						text={
							recommendation.option
								? `**${recommendation.option}**`
								: (recommendation.reason ?? "")
						}
						note={
							recommendation.option
								? (recommendation.reason ?? undefined)
								: undefined
						}
					/>
				</NativeSection>
			) : null}
		</>
	);
}
