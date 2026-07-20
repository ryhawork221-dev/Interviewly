import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { Button } from "@/components/ui/button";

export default async function HomePage() {
  const session = await getServerSession(authOptions);
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4">
      <h1 className="text-3xl font-bold text-foreground">Interviewly</h1>
      <p className="max-w-md text-center text-muted-foreground">
        Create tailored resumes and cover letters for your job applications.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        {session ? (
          <>
            <Button size="lg" render={<Link href="/dashboard" />}>
              Dashboard
            </Button>
            <Button variant="outline" size="lg" render={<Link href="/admin" />}>
              Admin Portal
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" render={<Link href="/auth" />}>
              Login
            </Button>
            <Button variant="outline" size="lg" render={<Link href="/admin/auth" />}>
              Admin Login
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
