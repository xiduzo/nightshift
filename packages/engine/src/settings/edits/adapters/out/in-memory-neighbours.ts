import type { Programs } from "../../application/ports";

export function inMemoryPrograms(found: string[] = []) {
	return {
		where: (program: string) =>
			found.includes(program) ? `/usr/bin/${program}` : null,
	} satisfies Programs;
}
