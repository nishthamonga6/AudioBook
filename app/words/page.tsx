import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Words } from "@/components/Words";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "My words" };

export default async function WordsPage() {
  const { name } = await requireSession();
  return (
    <>
      <Header name={name} />
      <Words />
    </>
  );
}
