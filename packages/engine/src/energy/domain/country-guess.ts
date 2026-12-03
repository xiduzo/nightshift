const TIME_ZONE_COUNTRIES: Record<string, string> = {
	"Europe/Amsterdam": "nl",
	"Europe/Athens": "gr",
	"Europe/Belgrade": "rs",
	"Europe/Berlin": "de",
	"Europe/Bratislava": "sk",
	"Europe/Brussels": "be",
	"Europe/Bucharest": "ro",
	"Europe/Budapest": "hu",
	"Europe/Copenhagen": "dk",
	"Europe/Dublin": "ie",
	"Europe/Helsinki": "fi",
	"Europe/Lisbon": "pt",
	"Europe/Ljubljana": "si",
	"Europe/Luxembourg": "lu",
	"Europe/Madrid": "es",
	"Europe/Oslo": "no",
	"Europe/Paris": "fr",
	"Europe/Podgorica": "me",
	"Europe/Prague": "cz",
	"Europe/Riga": "lv",
	"Europe/Rome": "it",
	"Europe/Skopje": "mk",
	"Europe/Sofia": "bg",
	"Europe/Stockholm": "se",
	"Europe/Tallinn": "ee",
	"Europe/Vienna": "at",
	"Europe/Vilnius": "lt",
	"Europe/Warsaw": "pl",
	"Europe/Zagreb": "hr",
	"Europe/Zurich": "ch",
	"Atlantic/Canary": "es",
	"Atlantic/Madeira": "pt",
	"Atlantic/Azores": "pt",
};

export function guessCountry(timeZone: string): string | null {
	return TIME_ZONE_COUNTRIES[timeZone] ?? null;
}

export const GRID_COUNTRIES = [
	"at",
	"be",
	"bg",
	"ch",
	"cz",
	"de",
	"dk",
	"ee",
	"es",
	"fi",
	"fr",
	"gr",
	"hr",
	"hu",
	"it",
	"lt",
	"lv",
	"me",
	"mk",
	"nl",
	"no",
	"pl",
	"pt",
	"ro",
	"se",
	"sk",
] as const;

export type CountryChoice = {
	timeZone: string;
	guess: string | null;
	countries: string[];
};

export function countryChoice(timeZone: string): CountryChoice {
	const guess = guessCountry(timeZone);
	const covered = guess !== null && GRID_COUNTRIES.some((c) => c === guess);
	return {
		timeZone,
		guess: covered ? guess : null,
		countries: [...GRID_COUNTRIES],
	};
}
