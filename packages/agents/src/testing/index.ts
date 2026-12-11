import { join } from "node:path";

export { defaultDeciderModel } from "../decider/domain/catalogue";

export {
	type FakeHarness,
	failingScript,
	fakeDecider,
	fakeHarness,
	reportingScript,
	usageLimitScript,
} from "./fake";

export { fakeBin } from "./fixtures/bin";

export function fixturePath(name: string): string {
	return join(import.meta.dir, "fixtures", name);
}
