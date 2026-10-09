import { redirect } from "next/navigation";

export default async function EditTaskRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/tasks?edit=${encodeURIComponent(id)}`);
}
