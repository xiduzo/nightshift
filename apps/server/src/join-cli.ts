import { joinCommand } from "./features/cli";

await joinCommand.run(process.argv.slice(2), "bun run join");
