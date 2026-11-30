import type { SecretsCipher } from "../../application/ports";
import { SECRETS_KEY_MIN } from "../../domain/kept-secret";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function webcryptoSecretsCipher(secret: string): SecretsCipher {
	if (secret.length < SECRETS_KEY_MIN) {
		throw new Error(
			`The secrets key is too short. Use at least ${SECRETS_KEY_MIN} characters.`,
		);
	}
	const key = (async () => {
		const base = await crypto.subtle.importKey(
			"raw",
			encoder.encode(secret),
			"HKDF",
			false,
			["deriveKey"],
		);
		return crypto.subtle.deriveKey(
			{
				name: "HKDF",
				hash: "SHA-256",
				salt: encoder.encode("nightshift"),
				info: encoder.encode("personal secrets v1"),
			},
			base,
			{ name: "AES-GCM", length: 256 },
			false,
			["encrypt", "decrypt"],
		);
	})();

	return {
		async seal(value, bound) {
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const sealed = await crypto.subtle.encrypt(
				{ name: "AES-GCM", iv, additionalData: encoder.encode(bound) },
				await key,
				encoder.encode(value),
			);
			return {
				ciphertext: Buffer.from(sealed).toString("base64"),
				iv: Buffer.from(iv).toString("base64"),
			};
		},
		async open(sealed, bound) {
			const plain = await crypto.subtle.decrypt(
				{
					name: "AES-GCM",
					iv: Buffer.from(sealed.iv, "base64"),
					additionalData: encoder.encode(bound),
				},
				await key,
				Buffer.from(sealed.ciphertext, "base64"),
			);
			return decoder.decode(plain);
		},
	};
}
