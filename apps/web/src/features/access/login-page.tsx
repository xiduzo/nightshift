import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui/components/card";
import { FieldDescription } from "@nightshift/ui/components/field";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { isConnectRequest } from "./access";
import { AccountForm } from "./account-form";

export function LoginPage({ redirect }: { redirect: string | undefined }) {
	const navigate = useNavigate();
	const router = useRouter();
	const queryClient = useQueryClient();
	return (
		<div className="flex min-h-svh items-center justify-center p-4 md:p-6">
			<Card className="w-full max-w-sm">
				<CardHeader>
					<CardTitle>Sign in to Night Shift</CardTitle>
					<CardDescription>
						Enter the email and password of your account.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<AccountForm
						mode="sign-in"
						submitLabel="Sign in"
						onDone={async () => {
							if (isConnectRequest(window.location.search)) return;
							await queryClient.invalidateQueries();
							if (redirect) router.history.push(redirect);
							else await navigate({ to: "/" });
						}}
						footer={
							<FieldDescription className="text-center">
								New here? Open the invitation link a member of a Space sent you.
							</FieldDescription>
						}
					/>
				</CardContent>
			</Card>
		</div>
	);
}
