import type { Metadata } from "next";
import { AiSetting } from "@/components/AiConsent";
import { Header } from "@/components/Header";
import { MatureSetting } from "@/components/Mature";
import { aiCompanies, mayUseAi } from "@/lib/ai-consent";
import { requireSession } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { User } from "@/models/User";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const { userId, name } = await requireSession();
  await connectDb();
  const user = await User.findById(userId).select("email mature aiConsent").lean();
  return (
    <>
      <Header name={name} />
      <main className="mx-auto max-w-3xl px-5 pb-16 pt-4 sm:px-8 sm:pt-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mb-8 mt-2 text-sm text-soft [overflow-wrap:anywhere]">{user?.email}</p>
        <MatureSetting initial={user?.mature ?? false} />
        <AiSetting companies={await aiCompanies()} initial={mayUseAi(user)} />
      </main>
    </>
  );
}
