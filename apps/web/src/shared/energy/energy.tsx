export function EstimateNote() {
	return (
		<span className="text-status-waiting">
			≈ Energy is an estimate from the tokens of each model. Not exact.
		</span>
	);
}

export function GridSource() {
	return (
		<span className="text-muted-foreground">
			The forecast is for the grid of a whole country, not for your own power.
			Data: Energy-Charts, Fraunhofer ISE, CC BY 4.0.
		</span>
	);
}
