import { createSettingsQueries } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/shared/api";
import { countryName } from "./cleaner-hour";

const settings = createSettingsQueries(orpc);

export function useGridCountry(): string | null {
	const code = useQuery({ ...settings.get(), meta: { quietErrors: true } }).data
		?.values.gridCountry;
	return code ? countryName(code) : null;
}
