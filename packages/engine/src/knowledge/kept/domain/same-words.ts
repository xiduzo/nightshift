const STOP: ReadonlySet<string> = new Set(
	"a an the of to in on at for from by with and or but so as is are was were be been it its this that these those then than there here also too both all every each any some you your we our they their them has have had does do did will would can could should must may when if while which who what how where very just only own still more most less such into out up down over under about after before between during through per via e.g i.e de het een van naar in op bij voor door met en of maar dus als is zijn was waren wordt worden dit dat deze die dan er hier ook alle elke je jij u uw we wij ze zij hun heeft hebben had kan kunnen moet moeten zal zullen wanneer terwijl welke wie wat hoe waar zeer alleen nog meer meest om te aan uit over onder na tot tussen tijdens pas".split(
		" ",
	),
);

const NEGATION: ReadonlySet<string> = new Set(
	"not no never none neither nor cannot can't don't doesn't didn't isn't aren't won't without n't niet nooit geen zonder noch".split(
		" ",
	),
);

const SAME_OVERLAP = 0.6;
const SAME_PART = 0.8;
const MIN_WORDS = 3;
const SAME_START = 4;

export type NoteWords = {
	words: ReadonlySet<string>;
	exact: ReadonlySet<string>;
	negated: readonly string[];
};

function stem(word: string): string {
	if (/[\d_./@:=-]/.test(word) || word.length < 4) return word;
	return word
		.replace(/(?<!s)s$/, "")
		.replace(/(?:ing|ed)$/, "")
		.replace(/e$/, "")
		.replace(/(.)\1$/, "$1");
}

export function noteWords(text: string): NoteWords {
	const words = new Set<string>();
	const exact = new Set<string>();
	const negated: string[] = [];
	let afterNegation = false;
	for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}_@./:='’%-]+/u)) {
		const token = raw
			.replace(/^[.:/='’-]+|[.:/='’-]+$/g, "")
			.replace(/’/g, "'");
		if (token === "") continue;
		if (NEGATION.has(token)) {
			afterNegation = true;
			negated.push("");
			continue;
		}
		if (STOP.has(token)) continue;
		if (/[\d_/@=-]|\w\.\w/.test(token)) exact.add(token);
		if (afterNegation) negated[negated.length - 1] = stem(token);
		afterNegation = false;
		words.add(stem(token));
	}
	return { words, exact, negated };
}

function wordOverlap(
	a: NoteWords,
	b: NoteWords,
): { overlap: number; part: number } {
	let shared = 0;
	for (const word of a.words) if (b.words.has(word)) shared++;
	const least = Math.min(a.words.size, b.words.size);
	const all = a.words.size + b.words.size - shared;
	return {
		overlap: all === 0 ? 0 : shared / all,
		part: least === 0 ? 0 : shared / least,
	};
}

function onlyIn(a: ReadonlySet<string>, b: ReadonlySet<string>): string[] {
	return [...a].filter((each) => !b.has(each));
}

function sameStart(a = "", b = ""): boolean {
	if (/[^\p{L}]/u.test(a + b)) return false;
	let shared = 0;
	while (shared < a.length && a[shared] === b[shared]) shared++;
	return shared >= SAME_START && shared * 2 >= Math.min(a.length, b.length);
}

export function differentWords(a: NoteWords, b: NoteWords): boolean {
	if (a.negated.length !== b.negated.length) return true;
	const denied = (of: NoteWords) => of.negated.filter((word) => word !== "");
	if (
		denied(a).length === denied(b).length &&
		denied(a).sort().join(" ") !== denied(b).sort().join(" ")
	) {
		return true;
	}
	if (
		onlyIn(a.exact, b.exact).length > 0 &&
		onlyIn(b.exact, a.exact).length > 0
	) {
		return true;
	}
	const left = onlyIn(a.words, b.words);
	const right = onlyIn(b.words, a.words);
	return (
		left.length === 1 && right.length === 1 && !sameStart(left[0], right[0])
	);
}

export function sameWords(a: NoteWords, b: NoteWords): boolean {
	if (Math.min(a.words.size, b.words.size) < MIN_WORDS) {
		return (
			a.negated.length === b.negated.length &&
			a.words.size === b.words.size &&
			onlyIn(a.words, b.words).length === 0
		);
	}
	if (differentWords(a, b)) return false;
	const { overlap, part } = wordOverlap(a, b);
	return overlap >= SAME_OVERLAP || part >= SAME_PART;
}
