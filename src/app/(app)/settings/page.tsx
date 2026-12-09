import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Settings } from "lucide-react";
import { signOut } from "@/auth";
import { requireUser } from "@/lib/data";
import { SIDEBAR_COOKIE } from "@/lib/theme";
import { SettingsView } from "@/components/SettingsView";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const sidebar = (await cookies()).get(SIDEBAR_COOKIE)?.value === "pinned" ? "pinned" : "auto";

  async function doSignOut() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <div>
      <header className="flex h-14 items-center gap-2.5 border-b border-line px-4 sm:px-6 lg:h-16">
        <Settings size={19} className="text-ink-2" />
        <h1 className="text-[17px] font-semibold">Settings</h1>
      </header>
      <SettingsView sidebar={sidebar} user={{ name: user.name ?? null, email: user.email ?? "" }} signOut={doSignOut} />
    </div>
  );
}
