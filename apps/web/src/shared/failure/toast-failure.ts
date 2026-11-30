import { toast } from "sonner";

export function toastFailure(title: string) {
	return (error: { message: string }) => {
		toast.error(`${title}: ${error.message}`);
	};
}
