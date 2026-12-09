export type NoteRefusal = "too-short" | "only-ids" | "not-alone" | "one-day";

export const MIN_NOTE_WORDS = 2;
const SHORT_STATUS_WORDS = 12;

const WORD = /[\p{L}][\p{L}'’-]*/gu;
const ISO_DAY = /\b\d{4}-\d{2}-\d{2}\b/;
const ITEM_KEY = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/;
const ITEM_NUMBER =
	/\b(?:prs?|mrs?|pull requests?|merge requests?|issues?|tickets?|incidents?|invoices?|facturen|factuur|orders?|tasks?|taak|taken)\s*(?:#|nr\.?\s*|no\.?\s*)?\d[\d-]*\b|#\d+\b/i;
const DAYS = /\b\d{4}-\d{2}-\d{2}\b/g;
const LISTED_NUMBERS = /\b(?!(?:19|20)\d{2}\b)\d{3,}\b/g;
const ID_TOKEN = /^(?:[A-Z][A-Z0-9]{1,9}-\d+|#?\d[\d.:/-]*|v\d[\d.]*)$/;

const REFERS_AT_START =
	/^(?:(?:it|they|that|those|these|this|he|she)\s+(?:is|was|are|were|has|had|have|does|did|do|works?|worked|fails?|failed|can|could|will|would|should|also|still|now|just)\b|(?:het|dit|dat|deze|die|ze|hij|zij)\s+(?:is|was|zijn|waren|werkt|werkte|faalt|faalde|kan|kon|zal|zou|moet|heeft|hebben|had|doet|deed|ook|nog|nu)\b|(?:same|idem|ditto|see|zie|as|zoals)\b.{0,24}\b(?:above|before|earlier|previous|boven|hierboven|eerder|vorige)\b)/i;
const REFERS_ANYWHERE =
	/\b(?:the above|see above|as above|as mentioned|mentioned (?:above|earlier|before)|the (?:previous|other|earlier) note|(?:note|notitie) (?:above|hierboven)|zie boven|zoals (?:gezegd|eerder|hierboven)|de vorige notitie)\b/i;

const NOW_STRONG =
	/\b(?:today(?:'s|’s)?|tonight|yesterday(?:'s|’s)?|this (?:morning|afternoon|evening|night)|last night(?:'s|’s)?|right now|at the moment|at this moment|just now|vandaag|vannacht|vanavond|vanochtend|vanmorgen|vanmiddag|gisteren|op dit moment|zojuist|zonet)\b/i;
const NOW_WEAK =
	/\b(?:currently|as of|for now|so far|this (?:week|run|time)|still|not\b.{0,24}\byet|since (?:yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:at|om)\s+\d{1,2}[:.]\d{2}|momenteel|deze (?:week|run|keer)|tot nu toe|nog niet|nog steeds|voorlopig|sinds (?:gisteren|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag))\b/i;

const STATUS_WORD =
	"merged|done|closed|open|opened|blocked|failing|running|pending|green|red|fixed|deployed|waiting|approved|paid|finished|scheduled|published|restarted|resolved|broken|down|in progress|in review|gemerged|gemerget|klaar|gesloten|geblokkeerd|rood|groen|betaald|afgerond|herstart|verstuurd|gepubliceerd|opgelost|gerepareerd|uitgerold|bezig";
const STATUS = new RegExp(
	`\\b(?:is|was|are|were|been|got|be|zijn|waren|staat|ligt|draait|wordt|werd)\\s+(?:(?:still|now|not|yet|currently|again|already|also|nog|nu|niet|weer|al|steeds|vandaag|today|om\\s+\\d{1,2}[:.]\\d{2})\\s+)*(?:${STATUS_WORD})\\b|\\bin progress\\b`,
	"i",
);
const HAPPENED =
	/\b(?:finished|completed|failed|succeeded|passed|bounced|replied|answered|crashed|timed out|gereageerd|geantwoord|gefaald|gelukt|mislukt|afgerond|verstuurd|herstart)\b/i;

const DID_AT_START =
	/^(?:(?:i|we)\s+(?:(?:have|had|just|also|then)\s+)*(?!need\b|feed\b|seed\b|speed\b)(?:[a-z]{2,}ed|ran|sent|found|wrote|made|did|saw|got|took|built|read)\b|(?:fixed|updated|merged|published|sent|added|removed|ran|reran|verified|checked|completed|deployed|created|closed|opened|pushed|restarted|tested|reviewed|finished|implemented|changed|replaced|bumped|wrote|committed|investigated|confirmed)\s+(?:the|a|an|all|and|my|its|this|that|\d|[A-Z][A-Z0-9]+-\d)|(?:ik|we|wij)\s+(?:heb|hebben|ben|zijn)\b)/i;

const DATED_AT_START =
	/^(?:(?:as of|per|on|op|sinds|since)\s+)?(?:\d{4}-\d{2}-\d{2}|today|vandaag|yesterday|gisteren)\b|^(?:today|tonight|yesterday|last night|this morning|vandaag|vannacht|gisteren|vanochtend)(?:'s|’s)?\b/i;
const DATED_CHECK =
	/\b(?:as of|(?:re-?)?verified|re-?check(?:ed)?|checked)(?:\s+(?:on|at))?\s+(?:\d{4}-\d{2}-\d{2}|today|now)\b|\b\d{4}-\d{2}-\d{2}\s+re-?(?:verified|check(?:ed)?)\b/i;

const RULE_WORD =
	/\b(?:when|whenever|if|always|never|before|after|do not|don't|must|should|because|so that|instead|first|means|unless|until|als|wanneer|altijd|nooit|moet|moeten|omdat|want|zodat|eerst|tenzij|voordat|nadat|betekent)\b/i;
const IMPERATIVE =
	/^(?:how )?to [a-z]+ |(?:^|[.:;!?]\s+|,\s+(?:and\s+|then\s+|en\s+|dan\s+)?)(?:then\s+|always\s+|never\s+|do not\s+|don't\s+|please\s+|first\s+)?(?:check|use|run|rerun|re-run|treat|filter|find|look|compare|wait|keep|put|open|search|read|skip|ask|add|set|call|pass|start|stop|avoid|prefer|make|take|try|write|send|book|link|grep|parse|controleer|gebruik|draai|zoek|wacht|vergelijk|stuur|boek|schrijf|lees|vermijd|zet|kijk|let|herstart|vraag|sla)\s+(?!\d)\S/i;

const CAN_EXPIRE =
	/\b\d{4}-\d{2}-\d{2}\b|\bv?\d+\.\d+(?:\.\d+)+\b|\bv\d+\b|\b(?:still|not\b.{0,24}\byet|currently|for now|as of|at the moment|temporar\w*|workaround|until|pending|nog niet|nog steeds|tijdelijk\w*|voorlopig|momenteel|totdat)\b/i;

export function noteRefusal(text: string): NoteRefusal | null {
	const note = text.trim();
	const words = note.match(WORD) ?? [];
	const tokens = note.split(/[\s,;()]+/).filter((each) => each.length > 0);
	const ids = tokens.filter((each) =>
		ID_TOKEN.test(each.replace(/[.:]+$/, "")),
	);
	if (tokens.length > 0 && ids.length * 2 >= tokens.length) return "only-ids";
	if (words.length < MIN_NOTE_WORDS) return "too-short";
	if (REFERS_AT_START.test(note) || REFERS_ANYWHERE.test(note)) {
		return "not-alone";
	}
	const dated = DATED_AT_START.test(note);
	const checked = DATED_CHECK.test(note);
	const strong = checked || NOW_STRONG.test(note);
	const day = ISO_DAY.test(note);
	const now = strong ? 2 : day || NOW_WEAK.test(note) ? 1 : 0;
	const open = /\bnot\b.{0,24}\byet\b|\bnog niet\b/i.test(note);
	const status =
		STATUS.test(note) || ((strong || day || open) && HAPPENED.test(note))
			? 1
			: 0;
	const did = DID_AT_START.test(note) ? 2 : 0;
	if (status === 0 && did === 0 && !dated && !checked) return null;
	const item =
		ITEM_KEY.test(note) ||
		ITEM_NUMBER.test(note) ||
		(note.replace(DAYS, " ").match(LISTED_NUMBERS) ?? []).length >= 3
			? 1
			: 0;
	const score = now + status + item + did + (dated ? 1 : 0);
	const acts = IMPERATIVE.test(note);
	if (score >= 4) return "one-day";
	if (acts) return null;
	if (score === 3) return "one-day";
	if (
		score === 2 &&
		!RULE_WORD.test(note) &&
		(now > 0 || did > 0 || words.length <= SHORT_STATUS_WORDS)
	) {
		return "one-day";
	}
	return null;
}

export function canExpire(text: string): boolean {
	return CAN_EXPIRE.test(text) || ITEM_KEY.test(text) || ITEM_NUMBER.test(text);
}
