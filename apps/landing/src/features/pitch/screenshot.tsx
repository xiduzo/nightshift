import { ASSETS } from "./links";

export function Screenshot({ name, alt }: { name: string; alt: string }) {
	return (
		<div className="aspect-[8/5] w-full overflow-hidden rounded-xl border bg-muted shadow-lg">
			<picture>
				<source
					media="(prefers-color-scheme: dark)"
					srcSet={`${ASSETS}/${name}-dark.png`}
				/>
				<img
					src={`${ASSETS}/${name}.png`}
					width={3200}
					height={2000}
					loading="lazy"
					className="block size-full"
					alt={alt}
				/>
			</picture>
		</div>
	);
}
