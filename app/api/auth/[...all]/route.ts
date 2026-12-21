import { createAuth } from "@/src/infrastructure/auth/better-auth.factory";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

async function handleAuthRequest(request: Request): Promise<Response> {
  const origin = new URL(request.url).origin;
  const auth = createAuth(getRuntimeEnv(), origin);
  return auth.handler(request);
}

export async function GET(request: Request): Promise<Response> {
  return handleAuthRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleAuthRequest(request);
}
