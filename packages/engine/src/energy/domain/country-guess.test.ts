import { expect, test } from "bun:test";
import { countryChoice, guessCountry } from "./country-guess";

test("a time zone of one country guesses that country", () => {
	expect(guessCountry("Europe/Amsterdam")).toBe("nl");
	expect(guessCountry("Atlantic/Canary")).toBe("es");
});

test("a time zone that says nothing about the place asks", () => {
	expect(guessCountry("UTC")).toBeNull();
	expect(guessCountry("Etc/GMT")).toBeNull();
	expect(guessCountry("Asia/Tokyo")).toBeNull();
});

test("a guess must be a country with a forecast", () => {
	expect(countryChoice("Europe/Amsterdam")).toMatchObject({ guess: "nl" });
	expect(countryChoice("Europe/Dublin").guess).toBeNull();
	expect(countryChoice("UTC").countries).toContain("nl");
});
