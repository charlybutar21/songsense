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
      activeRoute="register"
      eyebrow="Pendaftaran"
      heading="Buat akun baru"
      subheading="Mulai Live Translate (Mandarin, Bahasa Indonesia, English) dan arsip lirik lagumu."
      footerPrompt="Sudah punya akun?"
      footerLinkLabel="Masuk di sini"
      footerLinkHref="/login"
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
            htmlFor="register-name"
            className="font-mono-meta block text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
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
            className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-email"
            className="font-mono-meta block text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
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
            className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="font-mono-meta block text-[0.7rem] tracking-[0.04em] text-[var(--muted)] uppercase"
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
            className="min-h-11 w-full rounded border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="pt-2">
          <button type="submit" disabled={submitting} className="pill-primary w-full">
            {submitting ? "Membuat akun..." : "Daftar dan mulai"}
          </button>
        </div>
      </form>
    </AuthCard>
  );
}
