import { Button } from "@nightshift/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { Skeleton } from "@nightshift/ui/components/skeleton";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { authClient } from "@/shared/api";
import { accountQueries } from "./queries";
import { TwoFactorSetup } from "./two-factor-setup";

export function TwoFactorPage({ redirect }: { redirect: string | undefined }) {
	const navigate = useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	const status = useQuery(accountQueries.status());
	const started = useRef(false);
	if (status.data?.twoFactor.setUpNeeded) started.current = true;

	const back = useCallback(async () => {
		if (redirect) router.history.push(redirect);
		else await navigate({ to: "/" });
	}, [redirect, router, navigate]);

	const leave = async () => {
		await queryClient.invalidateQueries();
		await back();
	};

	useEffect(() => {
		if (!status.data || started.current) return;
		if (!status.data.signedIn) {
			void navigate({ to: "/login", search: { redirect }, replace: true });
		} else if (!status.data.twoFactor.setUpNeeded) void back();
	}, [status.data, navigate, back, redirect]);

	return (
		<div className="flex min-h-svh items-center justify-center p-4 md:p-6">
			<Card className="w-full max-w-md">
				<CardHeader>
					<CardTitle>Turn on two-factor sign-in</CardTitle>
					<CardDescription>
						This Host asks for a code from an authenticator app when you sign in
						from another computer. Turn it on once to continue.
					</CardDescription>
				</CardHeader>
				<CardContent>
					{status.data?.person && started.current ? (
						<TwoFactorSetup
							email={status.data.person.email}
							submitLabel="Continue to Night Shift"
							onDone={leave}
						/>
					) : (
						<Skeleton className="h-40 w-full" />
					)}
				</CardContent>
				<CardFooter>
					<Button
						variant="link"
						className="px-0"
						onClick={() =>
							void authClient.signOut().then(async () => {
								queryClient.clear();
								await navigate({ to: "/login" });
							})
						}
					>
						Sign out
					</Button>
				</CardFooter>
			</Card>
		</div>
	);
}
