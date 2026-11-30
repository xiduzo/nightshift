type Env = Record<string, string | undefined>;
type Spawn = (command: string[]) => void;

const spawnNotify: Spawn = (command) => {
	Bun.spawn(command, { stdout: "ignore", stderr: "inherit" });
};

export function notifySystemd(
	options: { env?: Env; spawn?: Spawn } = {},
): Timer | null {
	const env = options.env ?? process.env;
	const spawn = options.spawn ?? spawnNotify;
	if (!env.NOTIFY_SOCKET) return null;
	const send = (message: string) => {
		try {
			spawn(["systemd-notify", message]);
		} catch (error) {
			console.error(`systemd-notify ${message} failed:`, error);
		}
	};
	send("--ready");
	const watchdogMs = Number(env.WATCHDOG_USEC) / 1_000;
	if (!(watchdogMs > 0)) return null;
	const timer = setInterval(() => send("WATCHDOG=1"), watchdogMs / 2);
	timer.unref();
	return timer;
}
