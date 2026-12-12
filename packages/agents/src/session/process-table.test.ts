import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	processIdentity,
	processTable,
	processTableNow,
	procRow,
	psRows,
	zombiesStay,
} from "./process-table";

const BOOT = "a2f381e7-5ea7-4b31-bed8-1af336f79cac";
const STAT_TAIL =
	"0 -1 4194560 1248 933 6 1 0 1 0 0 20 0 1 0 2269487 6193152 425 18446744073709551615 1 1 0 0 0 0 0 4 65538 1 0 0 17 5 0 0 0 0 0 0 0 0 0 0 0 0 0";
const stat = (pid: number, name: string, state: string, ppid: number) =>
	`${pid} (${name}) ${state} ${ppid} ${pid} ${pid} ${STAT_TAIL}\n`;

const MACOS = `    1     0     1 Ss   Sat Dec 12 14:03:11 2026
  412     1   412 Ss   Sat Dec 12 14:03:20 2026
48611  9624 48611 Ss   Sat Dec 12 18:50:57 2026
48702 48611 48611 Z    Sat Dec 12 18:51:02 2026
48703 48611 48703 S+   Sat Dec  5 08:01:09 2026
`;
const PROCPS = `      1       0       1 Ss   Sat Dec 12 18:56:08 2026
     18       1       1 R    Sat Dec 12 18:56:12 2026
`;
const PROCPS_ONE =
	"      1       0       1 Ss   Sat Dec 12 18:56:08 2026 sh -c (exit 0) & sleep 0.2\n";
const BUSYBOX_NO_START = `    1     0     1 S  
   11     1     1 R  
`;
const BUSYBOX_ERROR =
	"ps: bad -o argument 'lstart', supported arguments: user,group,comm,args,pid,ppid,pgid,etime,nice,rgroup,ruser,time,tty,vsz,sid,stat,rss\n";
const BUSYBOX_PLAIN = `PID   USER     TIME  COMMAND
    1 root      0:00 sh -c ps
   11 root      0:00 ps
`;

describe("the output of ps", () => {
	test("macOS: each live process is a row with its start time, a zombie is not", () => {
		expect(psRows(MACOS)).toEqual([
			{
				pid: 1,
				ppid: 0,
				pgid: 1,
				startedAt: "Sat Dec 12 14:03:11 2026",
				command: "",
			},
			{
				pid: 412,
				ppid: 1,
				pgid: 412,
				startedAt: "Sat Dec 12 14:03:20 2026",
				command: "",
			},
			{
				pid: 48611,
				ppid: 9624,
				pgid: 48611,
				startedAt: "Sat Dec 12 18:50:57 2026",
				command: "",
			},
			{
				pid: 48703,
				ppid: 48611,
				pgid: 48703,
				startedAt: "Sat Dec 5 08:01:09 2026",
				command: "",
			},
		]);
	});

	test("procps: the same rows, and the command of one process", () => {
		expect(psRows(PROCPS).map((row) => [row.pid, row.ppid, row.pgid])).toEqual([
			[1, 0, 1],
			[18, 1, 1],
		]);
		expect(psRows(PROCPS_ONE)).toEqual([
			{
				pid: 1,
				ppid: 0,
				pgid: 1,
				startedAt: "Sat Dec 12 18:56:08 2026",
				command: "sh -c (exit 0) & sleep 0.2",
			},
		]);
	});

	test("BusyBox: output without a start time gives no row", () => {
		for (const output of [BUSYBOX_NO_START, BUSYBOX_ERROR, BUSYBOX_PLAIN, ""]) {
			expect(psRows(output)).toEqual([]);
		}
	});
});

describe("a stat file of /proc", () => {
	test("a live process is a row, with the boot and the start tick as its start", () => {
		expect(procRow(stat(57, "node", "S", 1), BOOT)).toEqual({
			pid: 57,
			ppid: 1,
			pgid: 57,
			startedAt: `${BOOT} 2269487`,
		});
	});

	test("a name with spaces and brackets does not move the fields", () => {
		expect(procRow(stat(58, "a b) R 9 (c", "R", 57), BOOT)).toMatchObject({
			pid: 58,
			ppid: 57,
			pgid: 58,
		});
	});

	test("a zombie, a dead process and a broken file are no row", () => {
		expect(procRow(stat(59, "sh", "Z", 1), BOOT)).toBeUndefined();
		expect(procRow(stat(60, "sh", "X", 1), BOOT)).toBeUndefined();
		expect(procRow("61 (sh) S", BOOT)).toBeUndefined();
		expect(procRow("", BOOT)).toBeUndefined();
	});
});

describe("the process table of a computer with /proc", () => {
	let root: string;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "nightshift-proc-"));
		const file = async (path: string, content: string) => {
			await mkdir(join(root, path, ".."), { recursive: true });
			await writeFile(join(root, path), content);
		};
		await file("sys/kernel/random/boot_id", `${BOOT}\n`);
		await file("self/stat", stat(7, "nightshift", "S", 1));
		await file("1/stat", stat(1, "tini", "S", 0));
		await file("7/stat", stat(7, "nightshift", "S", 1));
		await file("57/stat", stat(57, "node", "S", 7));
		await file("57/cmdline", "node\0/data/run a.mjs\0--model\0x\0");
		await file("58/stat", stat(58, "sh", "Z", 1));
		await file("59/status", "no stat file here");
		await file("meminfo", "MemTotal: 1 kB");
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	test("every live process is a row, a zombie and a folder that is gone are not", async () => {
		const expected = [1, 7, 57];
		expect(zombiesStay(root)).toBe(true);
		const pids = (rows: { pid: number }[] | undefined) =>
			rows?.map((row) => row.pid).sort((a, b) => a - b);
		expect(pids(await processTable(root))).toEqual(expected);
		expect(pids(processTableNow(root))).toEqual(expected);
	});

	test("one process gives its start and its command", async () => {
		expect(await processIdentity(57, root)).toEqual({
			startedAt: `${BOOT} 2269487`,
			command: "node /data/run a.mjs --model x",
		});
		expect(await processIdentity(58, root)).toBeUndefined();
		expect(await processIdentity(99, root)).toBeUndefined();
	});
});

describe("the process table of this computer", () => {
	test("this process is a row, and its start is the same each time", async () => {
		const row = (await processTable())?.find((one) => one.pid === process.pid);
		const now = processTableNow()?.find((one) => one.pid === process.pid);
		const identity = await processIdentity(process.pid);

		expect(row?.ppid).toBe(process.ppid);
		expect(now).toEqual(row);
		expect(identity?.startedAt).toBe(row?.startedAt ?? "none");
		expect(identity?.command).toContain("bun");
	});

	test("a process that is gone gives no start", async () => {
		const child = Bun.spawn(["true"]);
		await child.exited;
		expect(await processIdentity(child.pid)).toBeUndefined();
	});

	test("a zombie is not a row", async () => {
		const parent = Bun.spawn(["sh", "-c", "(exit 0) & echo $!; exec sleep 5"], {
			stdout: "pipe",
		});
		try {
			const reader = parent.stdout.getReader();
			const zombie = Number(
				new TextDecoder().decode((await reader.read()).value).trim(),
			);
			reader.releaseLock();
			await Bun.sleep(200);

			expect(() => process.kill(zombie, 0)).not.toThrow();
			const rows = await processTable();
			expect(rows?.some((row) => row.pid === parent.pid)).toBe(true);
			expect(rows?.some((row) => row.pid === zombie)).toBe(false);
		} finally {
			parent.kill("SIGKILL");
		}
	});
});
