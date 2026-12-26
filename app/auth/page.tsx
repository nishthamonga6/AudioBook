import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { Logo } from "@/components/Logo";
import { ScenePreview } from "@/components/ScenePreview";

export const metadata: Metadata = { title: "Log in" };

export default function AuthPage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
      <div className="mx-auto w-full max-w-sm animate-rise">
        <Logo />
        <h1 className="mt-10 font-display text-3xl font-semibold leading-tight tracking-tight">
          Your files, read aloud by a full cast.
        </h1>
        <AuthForm />
      </div>
      <ScenePreview />
    </main>
  );
}
