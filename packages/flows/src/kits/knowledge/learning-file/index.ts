/** The text of a learning's file: its header, its notes and the lines under a note. It imports only the layout of the knowledge folder, so every layer can use it. */

export {
	formatLearnings,
	formatPersonNote,
	LEARNINGS_GATE_TEXT_AWK,
	learningNotes,
	learningPreface,
	type ProposedNote,
	parseLearningNotes,
	parseLearnings,
	withoutNote,
} from "./learning-file";
