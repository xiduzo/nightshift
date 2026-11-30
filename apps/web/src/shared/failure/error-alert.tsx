import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { CircleAlertIcon } from "lucide-react";

export function ErrorAlert({
	title,
	error,
}: {
	title: string;
	error: { message: string } | null | undefined;
}) {
	if (!error) return null;
	return (
		<Alert variant="destructive">
			<CircleAlertIcon />
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription>{error.message}</AlertDescription>
		</Alert>
	);
}
