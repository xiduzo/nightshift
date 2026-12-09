/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import type { KeptSession } from "@/shared/api";
import {
	hostAnswerOf,
	keptLeft,
	type SessionCheck,
	signedInPerson,
	signInState,
} from "./sign-in-state";

const ADDRESS = "https://host.example.com";

const ada = { user: { id: "p1", name: "Ada", email: "ada@example.com" } };
const kept = ada;

const checking: SessionCheck = { answered: false, failed: false, data: null };
const noAnswer: SessionCheck = { answered: false, failed: true, data: null };
const signedIn: SessionCheck = { answered: true, failed: false, data: ada };
const revoked: SessionCheck = { answered: true, failed: false, data: null };

function stateAt(
	session: SessionCheck,
	keptSession: KeptSession | null = kept,
) {
	const person = signedInPerson(keptSession, session);
	return signInState({
		address: ADDRESS,
		kept: keptSession,
		session,
		restoredPerson: person?.id ?? null,
	});
}

describe("kept screens show at once with a stored sign-in", () => {
	test("while the Host check runs, the kept screens show as not current", () => {
		expect(stateAt(checking)).toEqual({
			status: "signed-in",
			person: ada.user,
			current: false,
		});
	});

	test("offline, the kept screens stay and show as not current", () => {
		expect(stateAt(noAnswer)).toEqual({
			status: "signed-in",
			person: ada.user,
			current: false,
		});
		expect(keptLeft(kept, noAnswer)).toBe(null);
	});

	test("the Host answer with the sign-in makes them current", () => {
		expect(stateAt(signedIn)).toEqual({
			status: "signed-in",
			person: ada.user,
			current: true,
		});
		expect(keptLeft(kept, signedIn)).toBe(null);
	});

	test("the screens wait until the kept reads are back", () => {
		expect(
			signInState({
				address: ADDRESS,
				kept,
				session: checking,
				restoredPerson: null,
			}),
		).toEqual({ status: "loading" });
	});
});

describe("a revoked sign-in ends at the first Host answer", () => {
	test("the Host answers without a sign-in: signed out, kept data goes", () => {
		expect(stateAt(revoked)).toEqual({ status: "signed-out" });
		expect(keptLeft(kept, revoked)).toBe("revoked");
	});

	test("a refusal of the Host counts as an answer, no answer does not", () => {
		expect(hostAnswerOf({ data: null, error: { status: 401 } })).toEqual({
			kind: "none",
		});
		expect(hostAnswerOf({ data: null, error: null })).toEqual({
			kind: "none",
		});
		for (const status of [0, 408, 429, 502, 503, 504]) {
			expect(
				hostAnswerOf({ data: null, error: { status, message: "down" } }),
			).toEqual({ kind: "no-answer", message: "down" });
		}
		expect(hostAnswerOf({ data: ada, error: null })).toEqual({
			kind: "session",
			session: ada,
		});
	});

	test("another person in the answer replaces the kept screens", () => {
		const bobUser = { id: "p2", name: "Bob", email: "bob@example.com" };
		const bob: SessionCheck = {
			answered: true,
			failed: false,
			data: { user: bobUser },
		};
		expect(keptLeft(kept, bob)).toBe("replaced");
		expect(stateAt(bob)).toEqual({
			status: "signed-in",
			person: bobUser,
			current: true,
		});
	});
});

describe("without a stored sign-in", () => {
	test("the phone waits for the Host, then goes to Connect when it does not answer", () => {
		expect(stateAt(checking, null)).toEqual({ status: "loading" });
		expect(stateAt(noAnswer, null)).toEqual({ status: "signed-out" });
	});

	test("no saved Host goes to Connect", () => {
		expect(
			signInState({
				address: null,
				kept: null,
				session: checking,
				restoredPerson: null,
			}),
		).toEqual({ status: "signed-out" });
	});
});
