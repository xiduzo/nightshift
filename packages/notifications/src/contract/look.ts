export type LookSignal = {
	kind: "failing" | "nothing" | "cost" | "length" | "slow";
	count?: number;
};

const runsInRow = (count: number | undefined) => `${count ?? 1} runs in a row`;

export function signalTitle(signal: LookSignal): string {
	switch (signal.kind) {
		case "failing":
			return (signal.count ?? 1) > 1
				? `Failed ${runsInRow(signal.count)}`
				: "Its last run failed";
		case "nothing":
			return `Nothing to do, ${runsInRow(signal.count)}`;
		case "cost":
			return "Its last run cost more than usual";
		case "length":
			return "Its last run took longer than usual";
		case "slow":
			return "Runs longer than usual";
	}
}
