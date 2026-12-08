import { afterEach, describe, expect, test } from "bun:test";
import type { ChangedFile } from "@nightshift/client";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ChangedFiles } from "./changed-files";

afterEach(cleanup);

function filesInFolder(count: number): ChangedFile[] {
	return Array.from({ length: count }, (_, index) => ({
		path: `notes/file-${index}.md`,
		status: "added",
		changes: [],
	}));
}

describe("the folders of a step's changed files", () => {
	test("start open when the step changed 20 files", () => {
		render(<ChangedFiles files={filesInFolder(20)} title="Files" />);
		expect(screen.queryByText("file-19.md")).not.toBeNull();
	});

	test("start closed when the step changed 21 files, and open on a click", () => {
		render(<ChangedFiles files={filesInFolder(21)} title="Files" />);
		expect(screen.queryByText("file-20.md")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: /notes/ }));

		expect(screen.queryByText("file-0.md")).not.toBeNull();
		expect(screen.queryByText("file-20.md")).not.toBeNull();
	});
});
