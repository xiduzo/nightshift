import { type MoonPhase, moonPhase } from "@nightshift/client";
import { useEffect, useState } from "react";

const CHECK_MS = 60 * 60 * 1000;

export function useMoonPhase(): MoonPhase {
	const [phase, setPhase] = useState(() => moonPhase());
	useEffect(() => {
		const timer = setInterval(() => setPhase(moonPhase()), CHECK_MS);
		return () => clearInterval(timer);
	}, []);
	return phase;
}

export function moonIcon(phase: MoonPhase, waiting = false): string {
	return `/moon/${phase}${waiting ? "-waiting" : ""}.svg`;
}
