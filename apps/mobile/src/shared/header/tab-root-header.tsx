import { AvatarButton } from "./header-button";
import type { HeaderItem } from "./header-items";
import { HeaderToolbar } from "./header-toolbar";

export function TabRootHeader({
	name,
	mark,
	right = [],
}: {
	name: string;
	mark: HeaderItem | null;
	right?: readonly HeaderItem[];
}) {
	return (
		<>
			<HeaderToolbar
				placement="left"
				items={[
					{
						kind: "view",
						key: "settings",
						element: (
							<AvatarButton
								name={name}
								label="Settings"
								hint={`Signed in as ${name}`}
								href="/settings"
							/>
						),
					},
					...(mark ? [mark] : []),
				]}
			/>
			{right.length > 0 ? (
				<HeaderToolbar placement="right" items={right} />
			) : null}
		</>
	);
}
