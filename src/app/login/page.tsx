import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { devLoginEnabled, googleConfigured, signIn } from "@/auth";
import { isDbConfigured } from "@/db";
import { getSessionUser } from "@/lib/data";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSessionUser()) redirect("/");
  const { error } = await searchParams;
  const authSecret = Boolean(process.env.AUTH_SECRET);
  const dbReady = isDbConfigured();
  const ready = googleConfigured && authSecret && dbReady;

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-10 pt-safe pb-safe">
      {/* Soft brand glow behind the card. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-[18%] h-72 w-72 -translate-x-[85%] rounded-full bg-cream opacity-50 blur-3xl dark:opacity-[0.12]" />
        <div className="absolute left-1/2 top-[22%] h-72 w-72 -translate-x-[15%] rounded-full bg-violet opacity-35 blur-3xl dark:opacity-20" />
      </div>
      <div className="relative w-full max-w-[380px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <Logo size={52} />
          <h1 className="mt-5 text-[26px] font-semibold tracking-tight">Welcome to Cyber Tasks</h1>
          <p className="mt-1.5 text-ink-2">Plan, track and ship work with your team.</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          {error && (
            <p className="tint mb-4 rounded-xl px-3 py-2 text-sm" style={{ ["--c" as string]: "#ef4444" }}>
              Sign-in failed. Please try again.
            </p>
          )}

          <form
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: "/" });
            }}
          >
            <button
              type="submit"
              disabled={!googleConfigured || !authSecret}
              className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-line-2 bg-surface font-medium shadow-card transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <GoogleIcon />
              Continue with Google
            </button>
          </form>

          {devLoginEnabled && (
            <form
              className="mt-5 border-t border-line pt-5"
              action={async (fd: FormData) => {
                "use server";
                await signIn("dev", { email: fd.get("email"), name: fd.get("name"), redirectTo: "/" });
              }}
            >
              <p className="mb-2 text-xs font-medium text-ink-3">Local dev login</p>
              <input
                name="email"
                type="email"
                required
                defaultValue="dev@cyber.test"
                className="mb-2 h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm outline-none focus:border-accent"
              />
              <input
                name="name"
                placeholder="Name"
                defaultValue="Dev Runner"
                className="mb-3 h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm outline-none focus:border-accent"
              />
              <button className="h-10 w-full rounded-xl bg-accent text-sm font-medium text-on-accent hover:bg-accent-hover">
                Sign in (dev)
              </button>
            </form>
          )}

          {!ready && (
            <div className="mt-5 border-t border-line pt-4 text-sm">
              <p className="mb-2 text-xs font-medium text-ink-3">Setup checklist</p>
              <ul className="space-y-1.5">
                <Check ok={dbReady} label="Neon Postgres connected (DATABASE_URL)" />
                <Check ok={authSecret} label="AUTH_SECRET set" />
                <Check ok={googleConfigured} label="AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET set" />
              </ul>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-start gap-2">
      <span className={ok ? "text-success" : "text-warning"}>{ok ? "✓" : "○"}</span>
      <span className={ok ? "text-ink-2" : "text-ink"}>{label}</span>
    </li>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
