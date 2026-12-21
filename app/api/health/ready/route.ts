import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export async function GET(): Promise<Response> {
  try {
    const env = getRuntimeEnv();
    await env.DB.prepare("SELECT 1 AS ok").first();

    return Response.json(
      {
        status: "ready",
        checks: {
          database: "up",
          aiConfigured: Boolean(env.GEMINI_API_KEY?.trim()),
        },
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch {
    return Response.json(
      {
        status: "degraded",
        checks: { database: "down" },
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
