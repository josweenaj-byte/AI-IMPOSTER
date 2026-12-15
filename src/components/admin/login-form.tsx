"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { adminLogin, ApiError } from "@/lib/client/api";

/**
 * Username + password. Errors stay inline above the button (wrong credentials, too many attempts,
 * no connection) and the password is cleared and refocused after a wrong try. On success the
 * console loads at `next` (always an /admin path).
 */
export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; locked: boolean } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const userRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (!username.trim()) {
      setError({ message: "Enter the username.", locked: false });
      userRef.current?.focus();
      return;
    }
    if (!password) {
      setError({ message: "Enter the password.", locked: false });
      passwordRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      await adminLogin(username.trim(), password);
      router.replace(next);
      router.refresh();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.status === 429) {
        setError({ message: "Too many attempts. Wait 15 minutes, then try again.", locked: true });
      } else if (apiErr?.status === 401) {
        setError({ message: "Wrong username or password.", locked: false });
        setPassword("");
        requestAnimationFrame(() => passwordRef.current?.focus());
      } else {
        setError({ message: apiErr?.message ?? "Couldn't sign in. Try again.", locked: false });
      }
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field
        ref={userRef}
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        disabled={pending}
      />
      <Field
        ref={passwordRef}
        label="Password"
        name="password"
        type={show ? "text" : "password"}
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={pending}
        trailing={
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            className="grid size-10 place-items-center rounded-full text-ink/60 transition-colors hover:bg-paper-dim hover:text-ink focus-visible:outline-2"
          >
            {show ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
          </button>
        }
      />
      <div aria-live="assertive" className="empty:hidden">
        {error && (
          <p
            role="alert"
            className="flex items-start gap-3 rounded-tile bg-pink-50 px-4 py-3.5 text-[0.9375rem] leading-snug text-ink"
          >
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-pink-deep" strokeWidth={2.4} />
            <span>{error.message}</span>
          </p>
        )}
      </div>
      <Button type="submit" block loading={pending} className="mt-1">
        {pending ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}
