import { redirect } from "next/navigation";

export default async function NewTaskRedirect({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const params = await searchParams;
  const applicationId = params.applicationId?.trim();
  const qs = new URLSearchParams({ new: "1" });
  if (applicationId) qs.set("applicationId", applicationId);
  redirect(`/tasks?${qs.toString()}`);
}
