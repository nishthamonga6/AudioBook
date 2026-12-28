"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Users } from "lucide-react";
import { api } from "@/lib/api";

/** Opens a listening room at this chapter. */
export function TogetherButton({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    setBusy(true);
    setError("");
    try {
      router.push(`/together/${(await api<{ code: string }>("/api/rooms", "POST", { bookId, chapterId })).code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <>
      <button disabled={busy} onClick={start} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper"><Users size={16} /><span className="ul">{busy ? "Opening a room…" : "Listen together"}</span></button>
      {error && <p role="alert" className="w-full text-romantic">{error}</p>}
    </>
  );
}
