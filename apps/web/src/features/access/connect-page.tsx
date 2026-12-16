import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { FieldError } from "@nightshift/ui/components/field";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { authClient } from "@/shared/api";
import { isConnectRequest } from "./access";

const UNKNOWN_AGENT = "An agent";

export function ConnectPage({ clientId }: { clientId: string | undefined }) {
	const [pending, setPending] = useState<"allow" | "deny" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const valid = clientId !== undefined && isConnectRequest(location.search);
	const client = useQuery({
		queryKey: ["connect", "client", clientId],
		enabled: valid,
		queryFn: async () => {
			const result = await authClient.oauth2.publicClient({
				query: { client_id: clientId ?? "" },
			});
			return result.data ?? null;
		},
	});
	const name = client.data?.client_name?.trim() || UNKNOWN_AGENT;

	async function answer(accept: boolean) {
		setPending(accept ? "allow" : "deny");
		setError(null);
		const result = await authClient.oauth2.consent({ accept });
		if (result.error) {
			setPending(null);
			setError(
				result.error.message ??
					"Night Shift could not send your answer. Start the connection again from the agent.",
			);
		}
	}

	return (
		<div className="flex min-h-svh items-center justify-center p-4 md:p-6">
			<Card className="w-full max-w-sm">
				<CardHeader>
					<CardTitle>
						{valid ? (
							client.isPending ? (
								<Skeleton className="h-5 w-48" />
							) : (
								`Let ${name} use Night Shift?`
							)
						) : (
							"This link is not complete"
						)}
					</CardTitle>
					<CardDescription>
						{valid
							? "It can read your projects and runs, save and start flows, stop runs and answer Gates, in the Spaces you are a member of. It acts as you."
							: "Start the connection again from the agent."}
					</CardDescription>
				</CardHeader>
				{error ? (
					<CardContent>
						<FieldError>{error}</FieldError>
					</CardContent>
				) : null}
				{valid ? (
					<CardFooter className="flex gap-2">
						<Button
							className="flex-1"
							disabled={pending !== null}
							onClick={() => void answer(true)}
						>
							{pending === "allow" ? "Allowing…" : "Allow"}
						</Button>
						<Button
							variant="outline"
							className="flex-1"
							disabled={pending !== null}
							onClick={() => void answer(false)}
						>
							{pending === "deny" ? "Denying…" : "Deny"}
						</Button>
					</CardFooter>
				) : null}
			</Card>
		</div>
	);
}
