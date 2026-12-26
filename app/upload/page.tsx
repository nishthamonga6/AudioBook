import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Uploader } from "@/components/Uploader";
import { requireSession } from "@/lib/auth";
import { maxUploadMb } from "@/lib/upload-limit";

export const metadata: Metadata = { title: "Upload" };

export default async function UploadPage() {
  const { name } = await requireSession();
  return (
    <>
      <Header name={name} />
      <Uploader maxMb={maxUploadMb()} />
    </>
  );
}
