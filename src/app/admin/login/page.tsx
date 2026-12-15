import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { Eyebrow, Heading } from "@/components/ui";
import { getAdmin } from "@/lib/auth/admin";

export const metadata: Metadata = { title: "Host sign-in" };
export const viewport: Viewport = { themeColor: "#1a4ff1" };

/** Only same-site console paths are valid return targets (no `//host`, no other sections). */
function safeNext(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !v.startsWith("/admin") || v.startsWith("//") || v.startsWith("/admin/login")) return "/admin";
  return v;
}

/**
 * /admin/login: the BeachHack blue ground with one white card, as the S08 admin's sign-in.
 * Already signed in? Straight on to the console.
 */
export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const next = safeNext((await searchParams).next);
  if (await getAdmin()) redirect(next);

  return (
    <main className="flex min-h-svh flex-1 flex-col items-center justify-center bg-blue px-4 py-12">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-[26rem] rounded-stage bg-white px-6 py-9 sm:px-10 sm:py-11"
      >
        <div className="flex items-center justify-between gap-3">
          <Eyebrow dot>AI Imposter</Eyebrow>
          <span className="rounded-full bg-ink px-2.5 py-1 text-[0.6875rem] font-semibold uppercase leading-none tracking-[0.12em] text-white">
            Host
          </span>
        </div>
        <Heading as="h1" id="login-title" size="lg" script="imposter" className="mt-6">
          Run the imposter
        </Heading>
        <p className="mt-3 text-[0.9375rem] font-light leading-relaxed text-ink/70">
          The host console for BeachHack&apos;27&apos;s live quiz. Sign in with the host account.
        </p>
        <div className="mt-8">
          <LoginForm next={next} />
        </div>
      </section>
      <p className="mt-6 text-[0.8125rem] font-light text-white/90">Players join from the game link, not here.</p>
    </main>
  );
}
