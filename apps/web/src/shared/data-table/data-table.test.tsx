import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { DataTable, dataTableColumns } from "./data-table";

afterEach(cleanup);

type Fruit = { name: string; count: number };

const column = dataTableColumns<Fruit>();

const columnsWith = (unit: string) =>
	column.columns([
		column.accessor("name", { header: "Name", enableSorting: true }),
		column.accessor("count", {
			header: "Count",
			cell: ({ row }) => `${row.original.count} ${unit}`,
		}),
	]);

const pieces = columnsWith("pieces");
const fruitName = (fruit: Fruit) => fruit.name;

const rowTexts = (container: HTMLElement) =>
	[...container.querySelectorAll("tbody tr")].map((row) => row.textContent);

const apple = { name: "apple", count: 1 };
const pear = { name: "pear", count: 2 };
const fig = { name: "fig", count: 3 };

test("a row shows its new values when its record changes, and the other rows stay", () => {
	const view = render(
		<DataTable columns={pieces} data={[apple, pear]} getRowId={fruitName} />,
	);
	expect(rowTexts(view.container)).toEqual(["apple1 pieces", "pear2 pieces"]);
	const pearRow = view.container.querySelectorAll("tbody tr")[1];

	view.rerender(
		<DataTable
			columns={pieces}
			data={[{ name: "apple", count: 5 }, pear]}
			getRowId={fruitName}
		/>,
	);

	expect(rowTexts(view.container)).toEqual(["apple5 pieces", "pear2 pieces"]);
	expect(view.container.querySelectorAll("tbody tr")[1]).toBe(pearRow);
});

test("every row follows new columns", () => {
	const view = render(
		<DataTable columns={pieces} data={[apple, pear]} getRowId={fruitName} />,
	);

	view.rerender(
		<DataTable
			columns={columnsWith("kg")}
			data={[apple, pear]}
			getRowId={fruitName}
		/>,
	);

	expect(rowTexts(view.container)).toEqual(["apple1 kg", "pear2 kg"]);
});

test("a click on a column head sorts the rows, and a new row takes its place", () => {
	const view = render(
		<DataTable
			columns={pieces}
			data={[pear, apple]}
			getRowId={fruitName}
			initialSorting={[{ id: "name", desc: true }]}
		/>,
	);
	expect(rowTexts(view.container)).toEqual(["pear2 pieces", "apple1 pieces"]);

	fireEvent.click(view.getByRole("button", { name: "Name" }));
	expect(rowTexts(view.container)).toEqual(["apple1 pieces", "pear2 pieces"]);

	view.rerender(
		<DataTable
			columns={pieces}
			data={[pear, apple, fig]}
			getRowId={fruitName}
			initialSorting={[{ id: "name", desc: true }]}
		/>,
	);
	expect(rowTexts(view.container)).toEqual([
		"apple1 pieces",
		"fig3 pieces",
		"pear2 pieces",
	]);
});

test("a row follows its new class and its new click action", () => {
	const clicked: string[] = [];
	const view = render(
		<DataTable
			columns={pieces}
			data={[apple]}
			getRowId={fruitName}
			rowClassName={() => "quiet"}
			onRowClick={(fruit) => clicked.push(`first ${fruit.name}`)}
		/>,
	);
	const row = () => view.container.querySelector("tbody tr") as HTMLElement;
	expect(row().className).toContain("quiet");

	view.rerender(
		<DataTable
			columns={pieces}
			data={[apple]}
			getRowId={fruitName}
			rowClassName={() => "loud"}
			onRowClick={(fruit) => clicked.push(`second ${fruit.name}`)}
		/>,
	);
	fireEvent.click(row());

	expect(row().className).toContain("loud");
	expect(clicked).toEqual(["second apple"]);
});

test("the next page shows the rows after the first page", () => {
	const view = render(
		<DataTable
			columns={pieces}
			data={[apple, pear, fig]}
			getRowId={fruitName}
			pageSize={2}
		/>,
	);
	expect(rowTexts(view.container)).toEqual(["apple1 pieces", "pear2 pieces"]);

	fireEvent.click(view.getByLabelText("Page 2"));

	expect(rowTexts(view.container)).toEqual(["fig3 pieces"]);
});
