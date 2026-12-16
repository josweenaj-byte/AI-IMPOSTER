"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Eye, EyeOff, UserRound } from "lucide-react";
import { Button, Field, PinInput } from "@/components/ui";
import { ADMIN_PIN_LENGTH } from "@/lib/auth/pin";
import { adminLogin, ApiError } from "@/lib/client/api";

type FieldErrors = { username?: string; pin?: string };

/**
 * Username, then the password as a row of PIN boxes. Filling the last box signs in on its own
 * (the button is there too). Missing input is flagged on its own field; what the server says
 * (wrong PIN, too many attempts, no connection) shows above the button. After a wrong try the
 * boxes shake, clear and take focus again. On success the console loads at `next` (always an
 * /admin path).
 */
export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<{ message: string; locked: boolean } | null>(null);
  const [shake, setShake] = useState(0);
  const pendingRef = useRef(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const userRef = useRef<HTMLInputElement>(null);

  const signIn = async (pinValue: string) => {
    // A ref, not state: the auto-submit on the last digit and a press of Enter can land together.
    if (pendingRef.current) return;
    const name = username.trim();
    if (!name) {
      setFieldErrors({ username: "Enter the username." });
      userRef.current?.focus();
      return;
    }
    if (pinValue.length < ADMIN_PIN_LENGTH) {
      setFieldErrors({ pin: pinValue ? `Enter all ${ADMIN_PIN_LENGTH} digits.` : "Enter the password." });
      pinRef.current?.focus();
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setFieldErrors({});
    setError(null);
    try {
      await adminLogin(name, pinValue);
      router.replace(next);
      router.refresh();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.status === 429) {
        setError({ message: "Too many attempts. Wait 10 minutes, then try again.", locked: true });
      } else if (apiErr?.status === 401) {
        setError({ message: "Wrong username or password.", locked: false });
        setPin("");
        setShake((n) => n + 1);
      } else {
        setError({ message: apiErr?.message ?? "Couldn't sign in. Try again.", locked: false });
      }
      pendingRef.current = false;
      setPending(false);
      // Back to the boxes once they are enabled again.
      requestAnimationFrame(() => pinRef.current?.focus());
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void signIn(pin);
      }}
      noValidate
      className="flex flex-col gap-5"
    >
      <Field
        ref={userRef}
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        autoFocus
        leading={<UserRound className="size-[18px]" strokeWidth={2} />}
        value={username}
        error={fieldErrors.username}
        onChange={(e) => {
          setUsername(e.target.value);
          if (fieldErrors.username) setFieldErrors((f) => ({ ...f, username: undefined }));
        }}
        onKeyDown={(e) => {
          // Enter in the username goes on to the PIN boxes while they are still empty.
          if (e.key === "Enter" && username.trim() && pin.length < ADMIN_PIN_LENGTH) {
            e.preventDefault();
            pinRef.current?.focus();
          }
        }}
        disabled={pending}
      />
      <PinInput
        ref={pinRef}
        label="Password"
        name="password"
        length={ADMIN_PIN_LENGTH}
        value={pin}
        onChange={(v) => {
          setPin(v);
          if (fieldErrors.pin) setFieldErrors((f) => ({ ...f, pin: undefined }));
        }}
        onComplete={(v: string) => void signIn(v)}
        revealed={show}
        shake={shake}
        error={fieldErrors.pin}
        hint={fieldErrors.pin ? undefined : `${ADMIN_PIN_LENGTH} digits. Signs in when the last one is in.`}
        disabled={pending}
        labelAction={
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
            className="-my-2 -mr-2 inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-medium text-ink/65 transition-colors hover:bg-paper-dim hover:text-ink focus-visible:outline-2"
          >
            {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
            {show ? "Hide" : "Show"}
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
