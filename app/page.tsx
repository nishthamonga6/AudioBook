import { redirect } from "next/navigation";

export default function Home() {
  redirect("/library"); // proxy.ts sends visitors without a session to /auth
}
