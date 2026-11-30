import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui-native/components/ui/alert";
import { Button } from "@nightshift/ui-native/components/ui/button";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { CircleAlert } from "lucide-react-native";

export function ErrorAlert({
	title,
	message,
	fix,
	onRetry,
}: {
	title: string;
	message: string;
	fix?: string;
	onRetry?: () => void;
}) {
	return (
		<Alert icon={CircleAlert} variant="destructive">
			<AlertTitle>{title}</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
			{fix ? <AlertDescription>{fix}</AlertDescription> : null}
			{onRetry ? (
				<Button
					variant="outline"
					size="sm"
					className="mt-2 h-auto min-h-11 self-start py-2"
					onPress={onRetry}
				>
					<Text>Try again</Text>
				</Button>
			) : null}
		</Alert>
	);
}
