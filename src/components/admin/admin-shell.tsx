"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { adminLogout } from "@/lib/client/api";
import { errorMessage } from "./use-action";

/** The bar's and the page's width and gutters, so the brand and the content share one left edge. */
export const CHROME = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-10";

/**
 * The signed-in frame: one quiet bar on white (brand + Host tag, the Games link, who is signed in
 * and Sign out) over a hairline, then the page. A skip link jumps to <main>.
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
    <div className="flex min-h-svh flex-1 flex-col bg-white">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <header className="border-b border-line">
        <div className={cn("flex h-16 items-center justify-between gap-4", CHROME)}>
          <div className="flex min-w-0 items-center gap-6">
            <Link href="/admin" className="flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-offset-4">
              <span aria-hidden className="size-2.5 bg-pink" />
              <span className="font-pixel text-[0.9375rem] uppercase leading-none tracking-[0.04em] text-ink">AI Imposter</span>
              <span className="rounded-full bg-ink px-2 py-1 text-[0.625rem] font-semibold uppercase leading-none tracking-[0.12em] text-white">
                Host
              </span>
            </Link>
            <nav aria-label="Console" className="hidden sm:block">
              <Link
                href="/admin"
                aria-current={onGames ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-full px-3.5 text-[0.875rem] font-medium transition-colors",
                  onGames ? "bg-paper-dim text-ink" : "text-ink/60 hover:bg-paper-dim hover:text-ink",
                )}
              >
                Games
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-[0.8125rem] font-light text-ink/60 md:inline">
              Signed in as <span className="font-medium text-ink">{username}</span>
            </span>
            <button
              type="button"
              onClick={signOut}
              disabled={leaving}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] font-semibold text-ink ring-1 ring-inset ring-line transition-[transform,box-shadow] duration-150 ease-out hover:ring-ink/30 active:scale-[0.97] disabled:opacity-50 motion-reduce:active:scale-100"
            >
              <LogOut aria-hidden className="size-4" strokeWidth={2.2} />
              {leaving ? "Signing out" : "Sign out"}
            </button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={cn("flex-1 pb-20 pt-6 outline-none lg:pt-8", CHROME)}>
        {children}
      </main>
    </div>
  );
}
