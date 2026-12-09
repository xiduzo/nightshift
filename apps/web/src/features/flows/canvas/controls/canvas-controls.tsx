import type { Flow, Position } from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import { ButtonGroup } from "@nightshift/ui/components/button-group";
import { Spinner } from "@nightshift/ui/components/spinner";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nightshift/ui/components/tooltip";
import {
	type FitViewOptions,
	Panel,
	useReactFlow,
	useStoreApi,
} from "@xyflow/react";
import { MaximizeIcon, MinusIcon, PlusIcon, WorkflowIcon } from "lucide-react";
import { FIT_VIEW } from "./fit-view";

const ADD_OFFSET = 32;

export function freeSpot(flow: Flow, position: Position): Position {
	let spot = { x: Math.round(position.x), y: Math.round(position.y) };
	while (
		flow.nodes.some(
			(node) =>
				Math.abs(node.position.x - spot.x) < ADD_OFFSET &&
				Math.abs(node.position.y - spot.y) < ADD_OFFSET,
		)
	) {
		spot = { x: spot.x + ADD_OFFSET, y: spot.y + ADD_OFFSET };
	}
	return spot;
}

export function useNewNodeSpot() {
	const { screenToFlowPosition } = useReactFlow();
	const store = useStoreApi();
	return (flow: Flow, at?: { x: number; y: number }): Position => {
		const rect = store.getState().domNode?.getBoundingClientRect();
		const center = at
			? screenToFlowPosition(at)
			: rect
				? screenToFlowPosition({
						x: rect.left + rect.width / 2,
						y: rect.top + rect.height / 3,
					})
				: { x: 0, y: 0 };
		return freeSpot(flow, { x: center.x - 120, y: center.y });
	};
}

export function CanvasControls({
	onAutoLayout,
	onCancelLayout,
	laying = false,
	fit = FIT_VIEW,
}: {
	onAutoLayout?: () => void;
	onCancelLayout?: () => void;
	laying?: boolean;
	fit?: FitViewOptions;
}) {
	const { zoomIn, zoomOut, fitView } = useReactFlow();
	const controls = [
		{
			label: "Zoom in",
			icon: PlusIcon,
			onClick: () => void zoomIn({ duration: 150 }),
		},
		{
			label: "Zoom out",
			icon: MinusIcon,
			onClick: () => void zoomOut({ duration: 150 }),
		},
		{
			label: "Fit view",
			icon: MaximizeIcon,
			onClick: () => void fitView({ ...fit, duration: 200 }),
		},
		...(onAutoLayout
			? [
					laying
						? {
								label: "Cancel auto layout",
								icon: Spinner,
								onClick: () => onCancelLayout?.(),
							}
						: {
								label: "Auto layout",
								icon: WorkflowIcon,
								onClick: onAutoLayout,
							},
				]
			: []),
	];
	return (
		<Panel position="bottom-left" className="m-3!">
			<ButtonGroup orientation="vertical" aria-label="Canvas controls">
				{controls.map(({ label, icon: Icon, onClick }, place) => (
					<Tooltip key={place}>
						<TooltipTrigger
							render={
								<Button
									variant="outline"
									size="icon-sm"
									className="bg-background dark:bg-background"
									aria-label={label}
									onClick={onClick}
								/>
							}
						>
							<Icon />
						</TooltipTrigger>
						<TooltipContent side="right">{label}</TooltipContent>
					</Tooltip>
				))}
			</ButtonGroup>
		</Panel>
	);
}
