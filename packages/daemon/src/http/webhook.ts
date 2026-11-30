import type { Engine, WebhookAnswer } from "@nightshift/engine";

export const WEBHOOK_MAX_BYTES = 1024 * 1024;

async function cappedBody(
	request: Request,
	max: number,
): Promise<Uint8Array | null> {
	const length = Number(request.headers.get("content-length") ?? "");
	if (Number.isFinite(length) && length > max) return null;
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > max) return null;
		chunks.push(value);
	}
	const body = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		body.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return body;
}

const json = (body: unknown, status: number) =>
	Response.json(body, { status, headers: { "cache-control": "no-store" } });

function answerResponse(answer: WebhookAnswer): Response {
	switch (answer.kind) {
		case "accepted":
		case "filtered":
			return json({ result: answer.kind }, 202);
		case "refused":
			return json({ message: answer.reason }, 409);
		case "not-found":
			return json({ message: "Not found." }, 404);
	}
}

export async function webhookResponse(
	engine: Pick<Engine, "webhook">,
	request: Request,
	ids: { projectId: string; scheduleId: string },
	max = WEBHOOK_MAX_BYTES,
): Promise<Response> {
	const body = await cappedBody(request, max);
	if (body === null) {
		return json({ message: "The body is too large." }, 413);
	}
	const { answer, done } = await engine.webhook({
		...ids,
		headers: request.headers,
		body,
	});
	done.catch((error) =>
		console.error(
			`[webhooks] the webhook of schedule ${ids.scheduleId} failed:`,
			error instanceof Error ? error.message : error,
		),
	);
	return answerResponse(answer);
}
