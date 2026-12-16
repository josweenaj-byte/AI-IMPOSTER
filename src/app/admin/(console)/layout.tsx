import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { getAdmin } from "@/lib/auth/admin";

export const metadata: Metadata = {
  title: { default: "Host console", template: "%s · Host · Design Heist" },
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Every signed-in console page. proxy.ts already redirects signed-out visits (UX); this re-checks
 * the session on the server so nothing renders without it. Data calls check again in their routes.
 */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return <AdminShell username={admin.username}>{children}</AdminShell>;
}
