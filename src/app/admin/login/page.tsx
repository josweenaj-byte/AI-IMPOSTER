import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { Eyebrow, Heading } from "@/components/ui";
import { SurfGround, surfCard } from "@/components/ui/surf-ground";
import { getAdmin } from "@/lib/auth/admin";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Host sign-in" };
// The phone's status bar matches the blue ground.
export const viewport: Viewport = { themeColor: "#1a4ff1" };

/** Only same-site console paths are valid return targets (no `//host`, no other sections). */
function safeNext(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !v.startsWith("/admin") || v.startsWith("//") || v.startsWith("/admin/login")) return "/admin";
  return v;
}

/**
 * /admin/login, dressed like the players' front door: the Design Heist blue with the surf along the
 * foot, one white card, a caps line carrying the Host badge, the title
 * with its pink word, one line of help, the form, and a footer line back to the players' door.
 * Already signed in? Straight on to the console.
 */
export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const next = safeNext((await searchParams).next);
  if (await getAdmin()) redirect(next);

  return (
    <SurfGround>
      {/* The foot padding keeps the card clear of the surf's crests on tall screens. */}
      <main className="flex flex-1 items-center justify-center px-4 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1rem))] pt-[max(1rem,env(safe-area-inset-top))] sm:pb-48 sm:pt-10">
        <section aria-labelledby="login-title" className={cn(surfCard, "max-w-[420px]")}>
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2">
              <Eyebrow dot>Design Heist</Eyebrow>
              <span className="rounded-full bg-ink px-2 py-1 text-[0.625rem] font-semibold uppercase leading-none tracking-[0.14em] text-white">
                Host
              </span>
            </div>
            <Heading
              as="h1"
              id="login-title"
              size="lg"
              script="heist"
              align="center"
              className="mt-3 text-[clamp(2.25rem,10vw,2.75rem)] leading-[1]"
            >
              Host the heist
            </Heading>
            <p className="mt-3 max-w-[32ch] text-balance text-[0.9375rem] font-light leading-relaxed text-ink/70">
              The host console for Design Heist, where players find the imposter image. Sign in with the host account.
            </p>
          </div>
          <div className="mt-7">
            <LoginForm next={next} />
          </div>
          <p className="mt-6 border-t border-line pt-2 text-center text-[0.875rem] font-light text-ink/65">
            Playing?{" "}
            <Link href="/" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">
              Join a game
            </Link>
          </p>
        </section>
      </main>
    </SurfGround>
  );
}
