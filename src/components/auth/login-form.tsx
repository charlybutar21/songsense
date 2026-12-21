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
      activeRoute="login"
      eyebrow="Akses akun"
      heading="Masuk ke VoiceSense"
      subheading="Lanjutkan sesi terjemahan meeting Mandarin dan arsip lirik lagumu."
      footerPrompt="Belum punya akun?"
      footerLinkLabel="Buat akun baru"
      footerLinkHref="/register"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <div
            role="alert"
            className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
          >
            {error}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="font-mono-meta block text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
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
            className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="login-password"
            className="font-mono-meta block text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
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
            className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="pt-2">
          <button type="submit" disabled={submitting} className="pill-primary w-full">
            {submitting ? "Memeriksa akun..." : "Masuk"}
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
