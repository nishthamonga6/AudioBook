import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { MoodPicker } from "@/components/MoodPicker";
import { requireSession } from "@/lib/auth";
import { loadCandidates } from "@/lib/shelf";

export const metadata: Metadata = { title: "Pick for me" };

export default async function PickPage() {
  const { userId, name } = await requireSession();
  return (
    <>
      <Header name={name} />
      <MoodPicker books={await loadCandidates(userId)} />
    </>
  );
}
