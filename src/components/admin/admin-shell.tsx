"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LayoutGrid, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminLogout } from "@/lib/client/api";
import { adminPress } from "./admin-ui";
import { errorMessage } from "./use-action";

/** The bar's and the page's width and gutters, so the brand and the content share one left edge. */
export const CHROME = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10";

/** The host's face in the account pill: one fixed seed, so it never changes between visits. */
const HOST_FACE = "reef";

/**
 * The signed-in frame, as the BeachHack admins (H4C, site-v2): the brand's pink line along the
 * top, one bar on the page's own ground with the brand + Host tag and the Games pill on the left,
 * and the account pill (face, name, "Signed in", sign out) on the right. The games list sits on the
 * pale mist ground under white cards; a game's console keeps its white ground. A skip link jumps
 * to <main>.
 */
export function AdminShell({ username, children }: { username: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const onGames = pathname === "/admin";

  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await adminLogout();
      router.replace("/admin/login");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
      setLeaving(false);
    }
  };

  return (
    <div className={cn("flex min-h-svh flex-1 flex-col text-ink", onGames ? "bg-mist" : "bg-white")}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-1 bg-pink" />

      <header className={cn("relative z-30", !onGames && "border-b border-line")}>
        <div className={cn("flex h-[68px] items-center justify-between gap-3 pt-1 sm:h-20", CHROME)}>
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            <Link href="/admin" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-offset-4">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink">
                <span className="size-3 bg-pink" />
              </span>
              <span className="truncate font-pixel text-[0.9375rem] uppercase leading-none tracking-[0.04em] text-ink max-[400px]:sr-only">
                AI Imposter
              </span>
              <span className="shrink-0 rounded-full bg-ink px-2 py-1 text-[0.625rem] font-semibold uppercase leading-none tracking-[0.12em] text-white">
                Host
              </span>
            </Link>
            <nav aria-label="Console">
              <Link
                href="/admin"
                aria-current={onGames ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[0.8125rem] font-semibold",
                  adminPress,
                  onGames
                    ? "border border-ink/[0.06] bg-white text-ink shadow-[0_1px_2px_rgb(10_10_10/0.05)]"
                    : "text-ink/60 hover:bg-paper-dim hover:text-ink",
                )}
              >
                <LayoutGrid aria-hidden className="size-4" strokeWidth={2.1} />
                <span className="max-sm:sr-only">Games</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-ink/[0.06] bg-white p-1 shadow-[0_1px_2px_rgb(10_10_10/0.05)]">
            <Avatar id={HOST_FACE} size={36} />
            <span className="hidden min-w-0 flex-col pl-1.5 pr-2 leading-tight sm:flex">
              <span className="sr-only">Signed in as </span>
              <span className="truncate text-[0.875rem] font-semibold text-ink">{username}</span>
              <span aria-hidden className="flex items-center gap-1.5 text-[0.75rem] text-ink/60">
                <span className="size-1.5 rounded-full bg-[#1f9d55]" />
                Signed in
              </span>
            </span>
            <button
              type="button"
              onClick={signOut}
              disabled={leaving}
              aria-label={leaving ? "Signing out" : "Sign out"}
              title="Sign out"
              className={cn(
                "grid size-9 place-items-center rounded-full bg-ink text-white hover:bg-[#2a2a2a] disabled:opacity-50",
                adminPress,
              )}
            >
              <LogOut aria-hidden className="size-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className={cn("flex-1 pb-20 pt-3 outline-none lg:pt-5", CHROME)}>
        {children}
      </main>
    </div>
  );
}
