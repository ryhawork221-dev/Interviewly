import { toast } from "sonner";

type ToastPromiseMessages<T> = {
  loading: string;
  success: string | ((data: T) => string);
  error: string | ((error: unknown) => string);
};

/**
 * Shows a Sonner loading → success/error toast for an async CRUD operation.
 * Returns the original promise so callers can still `await` the result.
 */
export function toastPromise<T>(
  promise: Promise<T>,
  messages: ToastPromiseMessages<T>,
): Promise<T> {
  toast.promise(promise, messages);
  return promise;
}
