import type { Metadata } from "next";
import { Saved } from "@/components/Saved";

export const metadata: Metadata = { title: "Saved" };

/** The same for everybody and stored on the device, because it has to open without internet. */
export default function SavedPage() {
  return <Saved />;
}
