/** The text of a learning's file: its header, its notes and the lines under a note. It imports only the layout of the knowledge folder, so every layer can use it. */

export {
	formatLearnings,
	formatPersonNote,
	isKeptNoteId,
	LEARNINGS_GATE_TEXT_AWK,
	learningNotes,
	learningPreface,
	type NoteChange,
	type ProposedNote,
	parseLearningNotes,
	parseLearnings,
	restoredNote,
	retiredNote,
	takeNote,
	withoutNote,
} from "./learning-file";
