import { stepsGround } from "../../test-support";
import { inMemoryMeasuredSteps } from "./in-memory-measured-steps";
import { logMeasuredSteps } from "./log-measured-steps";
import { measuredStepsContract } from "./measured-steps.contract";

measuredStepsContract("in memory", async () => {
	const port = inMemoryMeasuredSteps();
	return { port, recorded: async () => port.recorded };
});
measuredStepsContract("run log", async () => {
	const ground = await stepsGround();
	await ground.startStep({ runId: "r1", stepId: "s1" });
	await ground.startStep({ runId: "r1", stepId: "s2" });
	return {
		port: logMeasuredSteps({ log: ground.log }),
		recorded: ground.recorded,
	};
});
