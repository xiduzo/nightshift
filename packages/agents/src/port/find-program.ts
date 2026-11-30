export function findProgram(name: string): string | null {
	return Bun.which(name, { PATH: process.env.PATH ?? "" });
}
