import type { Database } from "@nightshift/db";
import type { startDevices } from "@nightshift/devices";
import type { SyncedDocuments } from "@nightshift/engine";
import { deliveryMoves } from "@nightshift/notifications";
import {
	documentAudience,
	sendsPushesFor,
	wireNotifications,
} from "./notifications";

type NotificationsWiring = Parameters<typeof wireNotifications>[0];
type DevicesEngine = Awaited<ReturnType<typeof startDevices>>["engine"];

export function notificationMoves(
	db: Database,
	settings: NotificationsWiring["settings"],
	owner: NotificationsWiring["owner"],
) {
	return deliveryMoves(db, sendsPushesFor(db, settings, owner));
}

export async function wireDaemonNotifications(
	deps: NotificationsWiring & {
		engine: NotificationsWiring["engine"] & Pick<DevicesEngine, "exchange">;
		documents: Pick<SyncedDocuments, "documentOf" | "watchStored">;
	},
) {
	const { engine, documents, owner } = deps;
	const notifications = await wireNotifications({
		db: deps.db,
		auth: deps.auth,
		env: deps.env,
		engine,
		settings: deps.settings,
		device: deps.device,
		owner,
		desktop: deps.desktop,
		slots: deps.slots,
	});
	engine.exchange.commands.onChanged(({ spaceId, runId }) => {
		notifications.runChanged(spaceId, runId).catch((error: unknown) => {
			console.error("Could not tell the open screens of a run:", error);
		});
	});
	const projectsChanged = (spaceId: string) => {
		notifications.projectsChanged(spaceId).catch((error: unknown) => {
			console.error("Could not tell the open screens of new projects:", error);
		});
	};
	engine.exchange.pendingOnHosts.onChanged(({ spaceId, runId }) => {
		notifications.runChanged(spaceId, runId).catch((error: unknown) => {
			console.error("Could not tell the open screens of a run:", error);
		});
	});
	const tellDocument = (name: string) => {
		documentAudience(name, {
			documentOf: (of) => documents.documentOf(of),
			personId: owner.userId,
		})
			.then(
				(audience) =>
					audience && notifications.documentChanged({ name, ...audience }),
			)
			.catch((error: unknown) => {
				console.error("Could not tell the open screens of a document:", error);
			});
	};
	documents.watchStored((document) => tellDocument(document.name));
	return {
		notifications,
		projectsChanged,
		tellDocument,
		learningsChanged: notifications.learningsChanged,
	};
}
