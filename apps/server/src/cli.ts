import { main } from "./features/cli";

export { main, setEmbedded } from "./features/cli";

if (import.meta.main) await main(process.argv.slice(2));
