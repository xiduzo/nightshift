type MatrixRow = { id: string; metadata: string };

export type Scored = { row: number; score: number };

export class VectorMatrix {
	private data: Float32Array;
	private readonly rows: MatrixRow[] = [];
	private readonly at = new Map<string, number>();

	constructor(
		readonly dim: number,
		capacity = 0,
	) {
		this.data = new Float32Array(withRoom(capacity) * dim);
	}

	get size(): number {
		return this.rows.length;
	}

	row(i: number): MatrixRow {
		return this.rows[i] as MatrixRow;
	}

	put(row: MatrixRow, vector: ArrayLike<number>): void {
		const base = this.slot(row) * this.dim;
		for (let d = 0; d < this.dim; d++) {
			this.data[base + d] = vector[d] as number;
		}
		this.normalize(base);
	}

	putBytes(row: MatrixRow, bytes: Uint8Array): void {
		const base = this.slot(row) * this.dim;
		new Uint8Array(
			this.data.buffer,
			this.data.byteOffset + base * 4,
			this.dim * 4,
		).set(bytes);
		this.normalize(base);
	}

	private slot(row: MatrixRow): number {
		let i = this.at.get(row.id);
		if (i === undefined) {
			i = this.rows.length;
			this.grow(i + 1);
			this.rows.push(row);
			this.at.set(row.id, i);
		} else {
			this.rows[i] = row;
		}
		return i;
	}

	private normalize(base: number): void {
		const { dim, data } = this;
		let norm = 0;
		for (let d = 0; d < dim; d++) {
			const x = data[base + d] as number;
			norm += x * x;
		}
		norm = Math.sqrt(norm) || 1;
		for (let d = 0; d < dim; d++) {
			data[base + d] = (data[base + d] as number) / norm;
		}
	}

	remove(id: string): void {
		const i = this.at.get(id);
		if (i === undefined) return;
		const last = this.rows.length - 1;
		const moved = this.rows[last] as MatrixRow;
		this.at.delete(id);
		if (i !== last) {
			this.rows[i] = moved;
			this.at.set(moved.id, i);
			const { dim } = this;
			this.data.copyWithin(i * dim, last * dim, (last + 1) * dim);
		}
		this.rows.pop();
	}

	nearest(
		query: ArrayLike<number>,
		k: number,
		keep?: (row: number) => boolean,
	): Scored[] {
		const { dim, data, rows } = this;
		const q = new Float64Array(dim);
		let norm = 0;
		for (let d = 0; d < dim; d++) {
			const x = query[d] as number;
			q[d] = x;
			norm += x * x;
		}
		norm = Math.sqrt(norm) || 1;
		const top = new TopK(k, (a, b) => {
			const ra = rows[a.row] as MatrixRow;
			const rb = rows[b.row] as MatrixRow;
			return a.score - b.score || (ra.id < rb.id ? 1 : ra.id > rb.id ? -1 : 0);
		});
		const wide = dim - (dim % 4);
		for (let i = 0; i < rows.length; i++) {
			let a0 = 0;
			let a1 = 0;
			let a2 = 0;
			let a3 = 0;
			const base = i * dim;
			let d = 0;
			for (; d < wide; d += 4) {
				const at = base + d;
				a0 += (data[at] as number) * (q[d] as number);
				a1 += (data[at + 1] as number) * (q[d + 1] as number);
				a2 += (data[at + 2] as number) * (q[d + 2] as number);
				a3 += (data[at + 3] as number) * (q[d + 3] as number);
			}
			for (; d < dim; d++) a0 += (data[base + d] as number) * (q[d] as number);
			const scored = { row: i, score: (a0 + a1 + a2 + a3) / norm };
			if (!top.wouldTake(scored)) continue;
			if (keep && !keep(i)) continue;
			top.add(scored);
		}
		return top.sorted();
	}

	private grow(rows: number): void {
		if (rows * this.dim <= this.data.length) return;
		const next = new Float32Array(withRoom(rows) * this.dim);
		next.set(this.data);
		this.data = next;
	}
}

function withRoom(rows: number): number {
	return rows + (rows >> 3) + 256;
}

class TopK {
	private readonly heap: Scored[] = [];

	constructor(
		private readonly k: number,
		private readonly worse: (a: Scored, b: Scored) => number,
	) {}

	wouldTake(item: Scored): boolean {
		if (this.k <= 0) return false;
		if (this.heap.length < this.k) return true;
		return this.worse(item, this.heap[0] as Scored) > 0;
	}

	add(item: Scored): void {
		const { heap } = this;
		if (heap.length < this.k) {
			heap.push(item);
			this.up();
			return;
		}
		heap[0] = item;
		this.down();
	}

	sorted(): Scored[] {
		return [...this.heap].sort((a, b) => this.worse(b, a));
	}

	private up(): void {
		const { heap } = this;
		let i = heap.length - 1;
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (this.worse(heap[i] as Scored, heap[parent] as Scored) >= 0) return;
			[heap[i], heap[parent]] = [heap[parent] as Scored, heap[i] as Scored];
			i = parent;
		}
	}

	private down(): void {
		const { heap } = this;
		let i = 0;
		for (;;) {
			const left = 2 * i + 1;
			const right = left + 1;
			let least = i;
			if (
				left < heap.length &&
				this.worse(heap[left] as Scored, heap[least] as Scored) < 0
			) {
				least = left;
			}
			if (
				right < heap.length &&
				this.worse(heap[right] as Scored, heap[least] as Scored) < 0
			) {
				least = right;
			}
			if (least === i) return;
			[heap[i], heap[least]] = [heap[least] as Scored, heap[i] as Scored];
			i = least;
		}
	}
}
