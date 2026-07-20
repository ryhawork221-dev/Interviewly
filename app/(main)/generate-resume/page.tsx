"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { generateResume, loadProfileOptions } from "@/lib/graphql/api";

interface Profile {
  _id: string;
  profileName: string;
}

export default function GenerateResumePage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [company, setCompany] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [aboutCompany, setAboutCompany] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [profileId, setProfileId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadProfileOptions()
      .then((data) => {
        setProfiles(data);
        if (data.length && !profileId) setProfileId(data[0]._id);
      })
      .catch(() => {});
  }, [profileId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!company.trim() || !jobTitle.trim() || !description.trim()) {
      setError("Company, job title, and description are required.");
      return;
    }
    if (!profileId) {
      setError("Please select a profile.");
      return;
    }
    setLoading(true);
    try {
      const data = await generateResume({
        company: company.trim(),
        title: jobTitle.trim(),
        aboutCompany: aboutCompany.trim(),
        description: description.trim(),
        link: link.trim(),
        profileId,
      });
      router.push(`/applications/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed");
    }
    setLoading(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <Card>
        <CardHeader>
          <CardTitle>Generate Resume &amp; Cover Letter</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="space-y-2">
              <Label htmlFor="company">Company *</Label>
              <Input
                id="company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="jobTitle">Job Title *</Label>
              <Input
                id="jobTitle"
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aboutCompany">About Company</Label>
              <Textarea
                id="aboutCompany"
                value={aboutCompany}
                onChange={(e) => setAboutCompany(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Job Description *</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                rows={6}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="link">Job Link</Label>
              <Input
                id="link"
                type="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile">Profile</Label>
              <NativeSelect
                id="profile"
                className="w-full"
                value={profileId || ""}
                onChange={(e) => setProfileId(e.target.value)}
              >
                <NativeSelectOption value="" disabled={profileId !== ""}>
                  Select profile
                </NativeSelectOption>
                {profiles.map((p) => (
                  <NativeSelectOption key={p._id} value={p._id}>
                    {p.profileName || p._id}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Generating..." : "Generate Resume & Cover Letter"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
