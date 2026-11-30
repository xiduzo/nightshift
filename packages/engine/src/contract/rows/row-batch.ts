declare const rows: unique symbol;

export type RowBatch =
	| readonly []
	| (readonly unknown[] & { readonly [rows]: true });
