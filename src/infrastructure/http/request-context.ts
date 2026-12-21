import { PUBLIC_WORKSPACE_ID } from "@/src/domain/entities/workspace";
import { createAppContainer, type AppContainer } from "@/src/infrastructure/container";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export interface PublicRequestContext {
  readonly container: AppContainer;
  /** Canonical shared workspace owner for public catalog, histories, and live sessions. */
  readonly workspaceUserId: string;
  /** Anonymized SHA-256 prefix of the caller IP for abuse protection without storing raw PII. */
  readonly clientRateLimitScope: string;
}

export async function getPublicRequestContext(request: Request): Promise<PublicRequestContext> {
  const container = createAppContainer(getRuntimeEnv());
  const clientRateLimitScope = await deriveClientRateLimitScope(request.headers);

  return {
    container,
    workspaceUserId: PUBLIC_WORKSPACE_ID,
    clientRateLimitScope,
  };
}

async function deriveClientRateLimitScope(headers: Headers): Promise<string> {
  const rawIp =
    headers.get("cf-connecting-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous";

  try {
    const encoded = new TextEncoder().encode(`voicesense-rl:${rawIp}`);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (let i = 0; i < 6; i += 1) {
      hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
    }
    return `ip_${hex}`;
  } catch {
    return "ip_global";
  }
}
