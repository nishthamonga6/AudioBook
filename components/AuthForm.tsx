"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@/lib/api";
import { safeNext } from "@/lib/together";

type Mode = "login" | "signup";

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, "POST", data);
      router.replace(safeNext(new URLSearchParams(location.search).get("next")) ?? (mode === "signup" ? "/discover" : "/library"));
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const signup = mode === "signup";
  return (
    <>
      <div className="mt-8 flex gap-6 text-sm">
        {(["login", "signup"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(""); }} className="ul tap text-soft hover:text-paper aria-pressed:text-paper">
            {m === "login" ? "Log in" : "Sign up"}
          </button>
        ))}
      </div>
      <form method="post" onSubmit={submit} className="mt-6 space-y-5">
        {signup && (
          <label className="block animate-rise text-sm text-soft">
            Name
            <input name="name" required maxLength={60} autoComplete="name" className="field text-base text-paper" />
          </label>
        )}
        <label className="block text-sm text-soft">
          Email
          <input name="email" type="email" required autoComplete="email" className="field text-base text-paper" />
        </label>
        <div className="text-sm text-soft">
          <label htmlFor="password">Password{signup && " (8 characters or more)"}</label>
          <div className="relative">
            <input id="password" name="password" type={show ? "text" : "password"} required minLength={signup ? 8 : undefined} autoComplete={signup ? "new-password" : "current-password"} className="field pr-10 text-base text-paper" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-0 top-1/2 -mr-3 grid size-11 -translate-y-1/2 place-items-center hover:text-paper">
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        {signup && (
          <label className="-mx-3 flex min-h-11 animate-rise items-center gap-3 px-3 text-sm">
            <input name="adult" type="checkbox" value="yes" required className="size-5 shrink-0 accent-butter" />
            I am 18 or older
          </label>
        )}
        <p role="alert" className="min-h-5 text-sm text-romantic">{error}</p>
        <button disabled={busy} className="cta w-full">{busy ? "One moment…" : signup ? "Create account" : "Log in"}</button>
      </form>
    </>
  );
}
