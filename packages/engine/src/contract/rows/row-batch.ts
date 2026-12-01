type RowStatement = {
	readonly _: { readonly dialect: "sqlite"; readonly result: unknown };
};

export type RowBatch = readonly RowStatement[];
