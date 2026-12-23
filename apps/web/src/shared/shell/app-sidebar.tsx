import { Badge } from "@nightshift/ui/components/badge";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@nightshift/ui/components/collapsible";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@nightshift/ui/components/dropdown-menu";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuAction,
	SidebarMenuBadge,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	SidebarRail,
	useSidebar,
} from "@nightshift/ui/components/sidebar";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	BookOpenIcon,
	BoxesIcon,
	ChevronRightIcon,
	ChevronsUpDownIcon,
	CircleUserRoundIcon,
	CoinsIcon,
	FolderIcon,
	FolderOpenIcon,
	HistoryIcon,
	HouseIcon,
	InboxIcon,
	KeyRoundIcon,
	type LucideIcon,
	MonitorIcon,
	MonitorSmartphoneIcon,
	MoonIcon,
	PlusIcon,
	Settings2Icon,
	SunIcon,
	SunMoonIcon,
	UsersIcon,
	WorkflowIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { type ComponentProps, memo, useState } from "react";
import { describeRunStatuses, RunsDonut } from "@/features/dashboard";
import { ThisDeviceName } from "@/features/devices";
import { useOpenGates } from "@/features/gates";
import {
	AddProjectDialog,
	projectQueries,
	useMayChange,
} from "@/features/projects";
import { SETTINGS_SECTIONS } from "@/features/settings";
import { SpaceSwitcher } from "@/features/spaces";
import type { Project } from "@/shared/api";
import { useActivePlace } from "./use-active-place";
import { useSidebarRange } from "./use-sidebar-range";

const TOP_PAGES = [{ to: "/" }, { to: "/inbox" }, { to: "/spend" }] as const;

export function AppSidebar(props: ComponentProps<typeof Sidebar>) {
	const active = TOP_PAGES[useActivePlace(TOP_PAGES)]?.to;
	const gates = useOpenGates();
	const open = gates.data?.length ?? 0;
	const projects = useQuery(projectQueries.list());

	return (
		<Sidebar collapsible="icon" {...props}>
			<SidebarHeader>
				<SpaceSwitcher />
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarMenu>
						<SidebarMenuItem>
							<SidebarMenuButton
								tooltip="Home"
								isActive={active === "/"}
								render={<Link to="/" />}
							>
								<HouseIcon aria-hidden="true" />
								<span>Home</span>
							</SidebarMenuButton>
						</SidebarMenuItem>
						<SidebarMenuItem>
							<SidebarMenuButton
								tooltip={open > 0 ? `Inbox, ${open} waiting` : "Inbox"}
								isActive={active === "/inbox"}
								render={<Link to="/inbox" />}
							>
								<span className="relative flex shrink-0">
									<InboxIcon aria-hidden="true" />
									{open > 0 ? (
										<Badge
											aria-label={`${open} ${open === 1 ? "gate waits" : "gates wait"} for you`}
											className="absolute -top-2 -right-2 hidden h-4 min-w-4 bg-status-waiting px-1 text-[10px] text-background tabular-nums group-data-[collapsible=icon]:inline-flex"
										>
											{open > 9 ? "9+" : open}
										</Badge>
									) : null}
								</span>
								<span>Inbox</span>
							</SidebarMenuButton>
							{open > 0 ? (
								<SidebarMenuBadge
									className="bg-status-waiting/15 text-status-waiting"
									aria-label={`${open} ${open === 1 ? "gate waits" : "gates wait"} for you`}
								>
									{open}
								</SidebarMenuBadge>
							) : null}
						</SidebarMenuItem>
						<SidebarMenuItem>
							<SidebarMenuButton
								tooltip="Spend"
								isActive={active === "/spend"}
								render={<Link to="/spend" />}
							>
								<CoinsIcon aria-hidden="true" />
								<span>Spend</span>
							</SidebarMenuButton>
						</SidebarMenuItem>
					</SidebarMenu>
				</SidebarGroup>
				<NavProjects projects={projects.data} />
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem>
						<SettingsMenu
							reachable={!projects.isError}
							loading={projects.isLoading}
						/>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}

function NavProjects({ projects }: { projects: Project[] | undefined }) {
	const mayChange = useMayChange();
	const [adding, setAdding] = useState(false);
	const range = useSidebarRange();
	return (
		<SidebarGroup>
			<SidebarGroupLabel>Projects</SidebarGroupLabel>
			<SidebarMenu>
				{projects?.map((project) => (
					<ProjectItem key={project.id} project={project} range={range} />
				))}
				<SidebarMenuItem>
					<SidebarMenuButton
						tooltip="Add project"
						className="text-sidebar-foreground/70"
						render={<button type="button" disabled={!mayChange} />}
						onClick={() => setAdding(true)}
					>
						<PlusIcon aria-hidden="true" />
						<span>Add project</span>
					</SidebarMenuButton>
				</SidebarMenuItem>
			</SidebarMenu>
			<AddProjectDialog open={adding} onOpenChange={setAdding} />
		</SidebarGroup>
	);
}

type ProjectPageRoute =
	| "/projects/$projectId/flows"
	| "/projects/$projectId/runs"
	| "/projects/$projectId/knowledge"
	| "/projects/$projectId/secrets";

const PROJECT_PAGES: {
	to: ProjectPageRoute;
	label: string;
	icon: LucideIcon;
}[] = [
	{ to: "/projects/$projectId/flows", label: "Flows", icon: WorkflowIcon },
	{ to: "/projects/$projectId/runs", label: "Runs", icon: HistoryIcon },
	{
		to: "/projects/$projectId/knowledge",
		label: "Knowledge",
		icon: BookOpenIcon,
	},
	{ to: "/projects/$projectId/secrets", label: "Secrets", icon: KeyRoundIcon },
];

const ProjectItem = memo(function ProjectItem({
	project,
	range,
}: {
	project: Project;
	range: number;
}) {
	const params = { projectId: project.id };
	const place = useActivePlace([
		{ to: "/projects/$projectId", params },
		{ to: "/projects/$projectId", params, fuzzy: true },
	]);
	const inProject = place >= 0;
	const [open, setOpen] = useState(inProject);
	const [wasInProject, setWasInProject] = useState(inProject);
	if (wasInProject !== inProject) {
		setWasInProject(inProject);
		setOpen(inProject);
	}
	const Icon = inProject ? FolderOpenIcon : FolderIcon;

	const running = (project.runs.statuses.running ?? 0) > 0;
	const inRange = project.runs.ranges.find((r) => r.range === range);
	const runs = inRange
		? `Last ${range} days: ${describeRunStatuses(inRange)}`
		: null;
	const label = [project.name, runs, running ? "A run is in progress" : null]
		.filter(Boolean)
		.join(". ");

	return (
		<Collapsible
			open={open}
			onOpenChange={setOpen}
			render={<SidebarMenuItem />}
		>
			<SidebarMenuButton
				tooltip={label}
				isActive={place === 0}
				render={<Link to="/projects/$projectId" params={params} />}
			>
				<span className="relative flex shrink-0">
					{inRange ? <RunsDonut runs={inRange} /> : <Icon aria-hidden="true" />}
					{running ? (
						<span className="absolute -top-0.5 -right-0.5 flex size-2">
							<span className="absolute inset-0 animate-ping rounded-full bg-status-running/60 motion-reduce:hidden" />
							<span className="relative size-2 rounded-full bg-status-running" />
						</span>
					) : null}
				</span>
				<span className="truncate">
					{project.name}
					{label !== project.name ? (
						<span className="sr-only">{label.slice(project.name.length)}</span>
					) : null}
				</span>
			</SidebarMenuButton>
			<CollapsibleTrigger
				render={
					<SidebarMenuAction className="transition-transform data-panel-open:rotate-90" />
				}
			>
				<ChevronRightIcon aria-hidden="true" />
				<span className="sr-only">Pages of {project.name}</span>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<SidebarMenuSub>
					<ProjectPages project={project} />
				</SidebarMenuSub>
			</CollapsibleContent>
		</Collapsible>
	);
});

function ProjectPages({ project }: { project: Project }) {
	const params = { projectId: project.id };
	const active = useActivePlace(
		PROJECT_PAGES.map(({ to }) => ({ to, params, fuzzy: true })),
	);
	return PROJECT_PAGES.map(({ to, label, icon: PageIcon }, index) => (
		<SidebarMenuSubItem key={to}>
			<SidebarMenuSubButton
				isActive={index === active}
				render={<Link to={to} params={params} />}
			>
				<PageIcon aria-hidden="true" />
				<span>{label}</span>
			</SidebarMenuSubButton>
		</SidebarMenuSubItem>
	));
}

function SettingsMenu({
	reachable,
	loading,
}: {
	reachable: boolean;
	loading: boolean;
}) {
	const { isMobile } = useSidebar();
	const onSettingsPage = useActivePlace(SETTINGS_PLACES) >= 0;
	const status = loading
		? "Connecting to Night Shift…"
		: reachable
			? "Night Shift is running"
			: "Cannot reach Night Shift";

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<SidebarMenuButton
						size="lg"
						tooltip={`Settings. ${status}`}
						isActive={onSettingsPage}
						className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
					/>
				}
			>
				<span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg border">
					<Settings2Icon aria-hidden="true" />
					<span
						aria-hidden="true"
						className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar ${
							loading
								? "bg-muted-foreground"
								: reachable
									? "bg-status-finished"
									: "bg-status-failed"
						}`}
					/>
				</span>
				<div className="grid flex-1 text-left text-sm leading-tight">
					<span className="truncate font-medium">Settings</span>
					<span
						className="truncate text-xs text-muted-foreground"
						aria-live="polite"
					>
						{status}
					</span>
				</div>
				<ChevronsUpDownIcon className="ml-auto" aria-hidden="true" />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				className="min-w-56"
				side={isMobile ? "bottom" : "right"}
				align="end"
			>
				<DropdownMenuGroup>
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							<BoxesIcon aria-hidden="true" />
							Space
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent className="min-w-48">
							<MenuLink to="/members" label="Members" icon={UsersIcon} />
							<MenuLink
								to="/devices"
								label="Devices"
								icon={MonitorSmartphoneIcon}
							/>
							<MenuLink
								to="/space-secrets"
								label="Secrets"
								icon={KeyRoundIcon}
							/>
						</DropdownMenuSubContent>
					</DropdownMenuSub>
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							<MonitorIcon aria-hidden="true" />
							<ThisDeviceName />
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent className="min-w-48">
							{SETTINGS_SECTIONS.map((section) => (
								<MenuLink
									key={section.key}
									to="/settings"
									section={section.key}
									label={section.label}
									icon={section.icon}
								/>
							))}
							<MenuLink to="/secrets" label="Secrets" icon={KeyRoundIcon} />
							<DropdownMenuSeparator />
							<MenuLink
								to="/settings"
								label="All settings"
								icon={Settings2Icon}
							/>
						</DropdownMenuSubContent>
					</DropdownMenuSub>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<MenuLink to="/account" label="Account" icon={CircleUserRoundIcon} />
					<ThemeSubmenu />
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const SETTINGS_PAGES = [
	"/members",
	"/devices",
	"/space-secrets",
	"/secrets",
	"/settings",
	"/account",
] as const;

const SETTINGS_PLACES = SETTINGS_PAGES.map((to) => ({ to }));

function MenuLink({
	to,
	section,
	label,
	icon: ItemIcon,
}: {
	section?: string;
	to: (typeof SETTINGS_PAGES)[number];
	label: string;
	icon: LucideIcon;
}) {
	return (
		<DropdownMenuItem
			render={
				section ? (
					<Link to="/settings" search={{ section }} />
				) : (
					<Link to={to} />
				)
			}
		>
			<ItemIcon aria-hidden="true" />
			{label}
		</DropdownMenuItem>
	);
}

const THEMES = [
	{ value: "light", label: "Light", icon: SunIcon },
	{ value: "dark", label: "Dark", icon: MoonIcon },
	{ value: "system", label: "System", icon: MonitorIcon },
] as const;

function ThemeSubmenu() {
	const { theme = "system", setTheme } = useTheme();
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<SunMoonIcon aria-hidden="true" />
				Theme
			</DropdownMenuSubTrigger>
			<DropdownMenuSubContent className="min-w-36">
				<DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
					{THEMES.map(({ value, label, icon: ItemIcon }) => (
						<DropdownMenuRadioItem key={value} value={value}>
							<ItemIcon aria-hidden="true" />
							{label}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}
