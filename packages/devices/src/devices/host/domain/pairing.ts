export type PairingCode = {
	deviceCode: string;
	userCode: string;
	expiresIn: number;
	interval: number;
};

export type PairingAnswer =
	| { status: "pending" }
	| { status: "slow-down" }
	| { status: "denied" }
	| { status: "expired" }
	| { status: "approved"; personId: string };

export type PairingReview = {
	userCode: string;
	status: "pending" | "approved" | "denied";
	deviceId: string;
};
