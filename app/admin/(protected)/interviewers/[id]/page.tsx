"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadInterviewer, updateInterviewer } from "@/lib/graphql/api";

interface InterviewerDoc {
  _id: string;
  name: string;
  email: string;
  location: string;
  linkedin: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

export default function EditInterviewerPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [doc, setDoc] = useState<InterviewerDoc | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    loadInterviewer(id)
      .then((data) => {
        if (!data || !data._id) {
          setDoc(null);
          setLoading(false);
          return;
        }
        setDoc(data);
        setName(data.name ?? "");
        setEmail(data.email ?? "");
        setLocation(data.location ?? "");
        setLinkedin(data.linkedin ?? "");
        setPhone(data.phone ?? "");
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const handleSave = async () => {
    if (!id) return;
    setError("");
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    try {
      await updateInterviewer({
        id,
        name: name.trim(),
        email: email.trim(),
        location: location.trim(),
        linkedin: linkedin.trim(),
        phone: phone.trim(),
      });
      router.push("/admin/interviewers");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <p className="text-muted-foreground">Interviewer not found.</p>
        <Button
          variant="link"
          className="mt-2 h-auto p-0"
          render={<Link href="/admin/interviewers" />}
        >
          ← Back
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/interviewers" />}
        >
          ← Interviewers
        </Button>
      </div>
      <div className="mb-4 flex items-center justify-end">
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
      {error ? (
        <Alert variant="destructive" className="mb-2">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="name">Name *</Label>
          <Input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="location">Location</Label>
          <Input
            id="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="linkedin">LinkedIn URL</Label>
          <Input
            id="linkedin"
            type="url"
            value={linkedin}
            onChange={(e) => setLinkedin(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="phone">Phone</Label>
          <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
    </div>
  );
}
