"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/src/components/auth/auth-card";
import { ApiClientError, apiClient } from "@/src/lib/api-client";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Masukkan nama panggilan atau nama lengkap minimal 2 karakter.");
      return;
    }
    if (!email.trim().includes("@")) {
      setError("Masukkan alamat email yang valid.");
      return;
    }
    if (password.length < 8) {
      setError("Kata sandi harus terdiri dari minimal 8 karakter.");
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.signUp({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      router.push("/");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Pendaftaran gagal. Silakan coba lagi beberapa saat.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      heading="Buat akun baru"
      subheading="Simpan riwayat terjemahan lagu dan makna ceritanya di ruang pribadimu."
      footerPrompt="Sudah punya akun?"
      footerLinkLabel="Masuk di sini"
      footerLinkHref="/login"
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
            htmlFor="register-name"
            className="block text-sm font-medium text-[var(--ink-primary)]"
          >
            Nama
          </label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama kamu"
            className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-email"
            className="block text-sm font-medium text-[var(--ink-primary)]"
          >
            Email
          </label>
          <input
            id="register-email"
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
            htmlFor="register-password"
            className="block text-sm font-medium text-[var(--ink-primary)]"
          >
            Kata sandi
          </label>
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimal 8 karakter"
            className="min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {submitting ? "Membuat akun..." : "Daftar dan mulai membaca"}
        </button>
      </form>
    </AuthCard>
  );
}
