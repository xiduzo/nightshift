import { computerPlaceContract } from "./computer-place.contract";
import { inMemoryComputerPlace } from "./in-memory-computer-place";
import { settingsComputerPlace } from "./settings-computer-place";

computerPlaceContract("in memory", (country) =>
	inMemoryComputerPlace({ country, timeZone: "Europe/Amsterdam" }),
);
computerPlaceContract("settings", (country) =>
	settingsComputerPlace({ country: () => country }),
);
