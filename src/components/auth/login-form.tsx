"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/src/components/auth/auth-card";
import { ApiClientError, apiClient } from "@/src/lib/api-client";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Masukkan email dan kata sandi terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.signIn({ email: email.trim(), password });
      router.push("/");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(
          err.status === 401
            ? "Email atau kata sandi tidak cocok. Silakan periksa kembali."
            : err.message,
        );
      } else {
        setError("Gagal masuk. Periksa koneksi internetmu lalu coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      heading="Masuk ke akunmu"
      subheading="Lanjutkan membaca koleksi terjemahan lirik lagu pribadimu."
      footerPrompt="Belum punya akun?"
      footerLinkLabel="Buat akun baru"
      footerLinkHref="/register"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[var(--ink-primary)]"
          >
            Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@email.com"
            className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-[var(--ink-primary)]"
          >
            Kata sandi
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi"
            className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {submitting ? "Memeriksa akun..." : "Masuk"}
        </button>
      </form>
    </AuthCard>
  );
}
