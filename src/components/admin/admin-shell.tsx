"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ExternalLink, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";
import { adminLogout } from "@/lib/client/api";
import { errorMessage } from "./use-action";
import bhMark from "../../../public/brand/bh8-mark.webp";

/** The bar's and the page's width and gutters, so the brand and the content share one left edge. */
export const CHROME = "mx-auto w-full max-w-[1400px] px-4 sm:px-6 lg:px-8";

/** Where a game's console puts its live status pill, in the bar's right side (see LiveStatus). */
export const BAR_SLOT_ID = "admin-bar-slot";

/** The host's face: one fixed seed, so it never changes between visits. */
const HOST_FACE = "reef";

/** One row of the account menu, as H4C's. */
const menuRow =
  "flex min-h-11 w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left text-[0.875rem] font-semibold text-ink transition-colors duration-150 hover:bg-paper-dim focus-visible:bg-paper-dim focus-visible:outline-none disabled:opacity-60";

/**
 * The signed-in frame, as the H4C admin (hfc_reg AdminShell): the brand's pink line along the top,
 * one bar on the page's own ground with the brand (mark, name, Host tag) on the left and, on the
 * right, the game's live status (portalled in by the console) and the account menu. The game's
 * sections float in a dock at the foot of the screen (GameConsole renders it), so <main> keeps
 * room for it. The bar scrolls away with the page. A skip link jumps to <main>.
 */
export function AdminShell({ username, children }: { username: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-1 flex-col bg-mist text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-1 bg-pink" />

      <header className="relative z-30">
        <div className={cn("flex h-[68px] items-center justify-between gap-3 pt-1 sm:h-20", CHROME)}>
          <Brand />
          <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
            <div id={BAR_SLOT_ID} className="contents" />
            <AccountMenu username={username} />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className={cn("flex-1 pb-32 pt-3 outline-none lg:pb-36 lg:pt-5", CHROME)}>
        {children}
      </main>
    </div>
  );
}

/** The BeachHack S08 mark (as the BeachHack admins' bar), the name, tagged Host so the console never gets mixed up with the players' pages. */
function Brand() {
  return (
    <Link href="/admin" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-offset-4">
      <Image src={bhMark} alt="" width={36} height={36} priority className="size-9 shrink-0 rounded-[10px]" />
      <span className="truncate text-[1.125rem] font-semibold tracking-[-0.01em] text-ink max-[359px]:sr-only">Design Heist</span>{" "}
      <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-white">Host</span>
      <span className="sr-only">, console</span>
    </Link>
  );
}

/**
 * Who is signed in, as H4C's account chip: a white pill (face, name, role) opening a menu with the
 * players' page and Sign out. A real menu for the keyboard: focus moves in on open, the arrow
 * keys, Home and End move between items, Escape closes it and returns to the button, and a click
 * or tab outside closes it.
 */
function AccountMenu({ username }: { username: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const name = username.charAt(0).toUpperCase() + username.slice(1);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);

  function onMenuKey(e: React.KeyboardEvent) {
    const list = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      list[(i + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
  }

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      await adminLogout();
      router.replace("/admin/login");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "flex min-h-11 min-w-0 items-center gap-2 rounded-full border bg-white py-1 pl-1 pr-2 text-left transition-[border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:active:scale-100 sm:pr-3",
          open
            ? "border-ink/25 shadow-[0_6px_16px_-10px_rgb(10_10_10/0.35)]"
            : "border-line shadow-[0_1px_2px_rgb(10_10_10/0.04)] hover:border-ink/25 hover:shadow-[0_6px_16px_-10px_rgb(10_10_10/0.35)]",
        )}
      >
        <Avatar id={HOST_FACE} size={36} />
        <span className="hidden min-w-0 flex-col sm:flex">
          <span className="max-w-[14ch] truncate text-[0.875rem] font-semibold leading-tight text-ink">{name}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[0.75rem] font-medium leading-tight text-ink/60">
            <span aria-hidden className="size-1.5 rounded-full bg-[#1f9d55]" />
            Host
          </span>
        </span>
        <span className="sr-only">{`Account menu for ${name}, signed in`}</span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ink/60 transition-transform duration-200", open && "rotate-180")} strokeWidth={2.4} />
      </button>

      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-[calc(100%+10px)] z-40 w-[min(19rem,calc(100vw-2rem))] overflow-hidden rounded-[22px] border border-line bg-white text-ink shadow-[0_1px_2px_rgb(10_10_10/0.04),0_24px_48px_-20px_rgb(10_10_10/0.3)]"
        >
          <div className="flex items-center gap-3.5 px-5 pb-4 pt-5">
            <Avatar id={HOST_FACE} size={48} />
            <div className="min-w-0">
              <p className="truncate text-[1rem] font-semibold">{name}</p>
              <p className="mt-0.5 text-[0.8125rem] text-ink/60">Host · Design Heist</p>
            </div>
          </div>
          <div className="flex flex-col gap-0.5 border-t border-line p-2">
            <a href="/" target="_blank" rel="noreferrer" role="menuitem" onClick={() => setOpen(false)} className={menuRow}>
              <ExternalLink aria-hidden className="size-[18px] shrink-0 text-ink/60" strokeWidth={2} />
              Open the players&apos; page
            </a>
          </div>
          <div className="border-t border-line p-2">
            <button type="button" role="menuitem" disabled={busy} onClick={signOut} className={menuRow}>
              <LogOut aria-hidden className="size-[18px] shrink-0 text-ink/60" strokeWidth={2} />
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
