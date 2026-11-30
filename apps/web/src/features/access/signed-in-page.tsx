export function SignedInPage({ name }: { name: string | undefined }) {
	return (
		<div>
			<h1>Dashboard</h1>
			<p>Welcome {name}</p>
		</div>
	);
}
