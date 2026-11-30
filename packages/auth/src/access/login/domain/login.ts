import { Refusal } from "@nightshift/refusal";

export type LoginInput = {
	email: string;
	password: string;
	name?: string;
	resetTwoFactor?: boolean;
};

export const MIN_PASSWORD_LENGTH = 8;

export function loginEmail(input: LoginInput): string {
	const email = input.email.trim().toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		throw new Refusal("invalid", `${input.email} is not an email address.`);
	}
	if (input.password.length < MIN_PASSWORD_LENGTH) {
		throw new Refusal(
			"invalid",
			`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
		);
	}
	return email;
}

export function emailTaken(email: string): Refusal {
	return new Refusal("conflict", `Another Person here signs in with ${email}.`);
}
