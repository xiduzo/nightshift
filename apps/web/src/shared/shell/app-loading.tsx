import {
	Empty,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@nightshift/ui/components/empty";
import { Spinner } from "@nightshift/ui/components/spinner";

export function AppLoading() {
	return (
		<Empty className="min-h-svh animate-in delay-300 duration-300 fill-mode-backwards fade-in">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<Spinner />
				</EmptyMedia>
				<EmptyTitle>Night Shift is getting ready</EmptyTitle>
			</EmptyHeader>
		</Empty>
	);
}
