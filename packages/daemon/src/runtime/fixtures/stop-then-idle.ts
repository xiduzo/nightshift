import { stopWithAgents } from "../agent-exit";

await stopWithAgents(async () => {})();
console.log("stopped");
