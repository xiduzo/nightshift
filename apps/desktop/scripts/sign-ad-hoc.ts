const bundle = process.env.ELECTROBUN_WRAPPER_BUNDLE_PATH;

if (
	process.env.ELECTROBUN_OS === "macos" &&
	!process.env.ELECTROBUN_DEVELOPER_ID &&
	bundle
) {
	const sign = Bun.spawnSync(
		["codesign", "--force", "--deep", "--sign", "-", bundle],
		{ stdout: "inherit", stderr: "inherit" },
	);
	if (sign.exitCode !== 0) {
		throw new Error(`codesign failed for ${bundle}`);
	}
	const verify = Bun.spawnSync(
		["codesign", "--verify", "--deep", "--strict", bundle],
		{ stdout: "inherit", stderr: "inherit" },
	);
	if (verify.exitCode !== 0) {
		throw new Error(`The ad-hoc signature of ${bundle} is not valid`);
	}
	console.log(`sign-ad-hoc: sealed ${bundle}`);
}
