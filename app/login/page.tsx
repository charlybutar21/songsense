import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/src/components/auth/login-form";
import { createAppContainer } from "@/src/infrastructure/container";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Masuk - VoiceSense",
};

export default async function LoginPage() {
  const reqHeaders = await headers();
  const container = createAppContainer(getRuntimeEnv());
  const sessionUser = await container.authSession.getSessionUser(reqHeaders);

  if (sessionUser) {
    redirect("/");
  }

  return <LoginForm />;
}
