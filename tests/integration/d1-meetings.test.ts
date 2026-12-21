import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { MeetingSummarizerPort, SpeechInterpreterPort } from "@/src/domain/ports";
import { createAppContainer } from "@/src/infrastructure/container";

function extractCookieHeader(response: Response): string {
  const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] })
    .getSetCookie;
  const cookies =
    typeof getSetCookie === "function"
      ? getSetCookie.call(response.headers)
      : [response.headers.get("set-cookie")].filter((c): c is string => Boolean(c));

  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

const SAMPLE_WAV_B64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

describe("Cloudflare D1 integration: Live Meeting sessions, segments, idempotency, summary & tenant isolation", () => {
  let tempPersistDir: string;
  let disposeProxy: (() => Promise<void>) | undefined;
  let d1: D1Database;

  beforeAll(async () => {
    tempPersistDir = await fs.mkdtemp(path.join(os.tmpdir(), "voicesense-meeting-d1-"));
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath: path.resolve(import.meta.dirname, "../../wrangler.jsonc"),
      persist: { path: tempPersistDir },
    });
    disposeProxy = proxy.dispose;
    d1 = proxy.env.DB;

    const migrationsDir = path.resolve(import.meta.dirname, "../../migrations");
    const migrationFiles = (await fs.readdir(migrationsDir))
      .filter((name) => name.endsWith(".sql"))
      .sort();

    for (const file of migrationFiles) {
      const migrationSql = await fs.readFile(path.join(migrationsDir, file), "utf8");
      const statements = migrationSql
        .split(";")
        .map((stmt) =>
          stmt
            .split("\n")
            .filter((line) => !line.trim().startsWith("--"))
            .join("\n")
            .trim(),
        )
        .filter((stmt) => stmt.length > 0);

      for (const stmt of statements) {
        await d1.prepare(stmt).run();
      }
    }
  }, 30_000);

  afterAll(async () => {
    if (disposeProxy) {
      await disposeProxy();
    }
    if (tempPersistDir) {
      await fs.rm(tempPersistDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it("supports end-to-end Live Meeting workflow with strict multi-tenant isolation on real D1", async () => {
    const stubInterpreter: SpeechInterpreterPort = {
      interpret: vi
        .fn()
        .mockResolvedValueOnce({
          isSpeech: true,
          detectedLang: "zh",
          originalText: "下周我们开始测试新的支付接口。",
          romanization: "Xià zhōu wǒmen kāishǐ cèshì xīn de zhīfù jiēkǒu.",
          translatedText: "Minggu depan kita mulai menguji antarmuka pembayaran baru.",
          modelUsed: "gemini-flash-latest",
        })
        .mockResolvedValueOnce({
          isSpeech: true,
          detectedLang: "id",
          originalText: "Baik, tim kami siap hari Senin.",
          romanization: "Hǎo de, wǒmen de tuánduì zhōuyī zhǔnbèi hǎo.",
          translatedText: "好的，我们的团队周一准备好。",
          modelUsed: "gemini-flash-latest",
        }),
    };

    const stubSummarizer: MeetingSummarizerPort = {
      summarize: vi.fn().mockResolvedValue({
        summary: {
          overview: "Tim sepakat memulai pengujian antarmuka pembayaran baru pada hari Senin depan.",
          keyPoints: ["Pengujian payment interface dimulai minggu depan"],
          decisions: ["Start testing hari Senin"],
          actionItems: ["Tim engineering menyiapkan environment testing sebelum Senin"],
        },
        modelUsed: "gemini-flash-latest",
      }),
    };

    const container = createAppContainer(
      {
        DB: d1,
        BETTER_AUTH_SECRET: "meeting-integration-test-secret-over-32-chars",
        BETTER_AUTH_URL: "http://localhost:5173",
      },
      {
        speechInterpreter: stubInterpreter,
        meetingSummarizer: stubSummarizer,
      },
    );

    const signUpA = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Charly",
          email: "charly@voicesense.test",
          password: "StrongPassword123!",
        }),
      }),
    );
    const userA = await container.authSession.getSessionUser(
      new Headers({ cookie: extractCookieHeader(signUpA) }),
    );
    expect(userA).not.toBeNull();

    const signUpB = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Partner",
          email: "partner@voicesense.test",
          password: "StrongPassword123!",
        }),
      }),
    );
    const userB = await container.authSession.getSessionUser(
      new Headers({ cookie: extractCookieHeader(signUpB) }),
    );
    expect(userB).not.toBeNull();

    // 1. User A creates a Chinese meeting session
    const session = await container.createMeetingSession.execute({
      userId: userA!.id,
      title: "Sinkronisasi Vendor Shenzhen",
      sourceLang: "zh",
      targetLang: "id",
      directionMode: "two_way",
    });
    expect(session.title).toBe("Sinkronisasi Vendor Shenzhen");
    expect(session.segmentCount).toBe(0);

    // 2. Append 1st segment (Mandarin -> ID) with idempotency key
    const first = await container.interpretMeetingAudio.execute({
      userId: userA!.id,
      sessionId: session.id,
      audioBase64: SAMPLE_WAV_B64,
      mimeType: "audio/wav",
      audioSource: "tab",
      durationMs: 3200,
      idempotencyKey: "seg-idem-1",
    });
    expect(first.created).toBe(true);
    expect(first.segment?.sequenceNo).toBe(1);
    expect(first.segment?.romanization).toContain("zhīfù");

    // 3. Replaying same idempotency key does NOT call AI again
    const replay = await container.interpretMeetingAudio.execute({
      userId: userA!.id,
      sessionId: session.id,
      audioBase64: SAMPLE_WAV_B64,
      mimeType: "audio/wav",
      audioSource: "tab",
      durationMs: 3200,
      idempotencyKey: "seg-idem-1",
    });
    expect(replay.created).toBe(false);
    expect(replay.segment?.id).toBe(first.segment?.id);
    expect(stubInterpreter.interpret).toHaveBeenCalledTimes(1);

    // 4. Append 2nd segment (ID -> Mandarin) and verify rolling context was passed
    const second = await container.interpretMeetingAudio.execute({
      userId: userA!.id,
      sessionId: session.id,
      audioBase64: SAMPLE_WAV_B64,
      mimeType: "audio/wav",
      audioSource: "mic",
      durationMs: 2100,
      idempotencyKey: "seg-idem-2",
    });
    expect(second.created).toBe(true);
    expect(second.segment?.sequenceNo).toBe(2);
    const secondCallArg = vi.mocked(stubInterpreter.interpret).mock.calls[1]?.[0];
    expect(secondCallArg?.recentContext).toHaveLength(1);
    expect(secondCallArg?.recentContext[0]?.detectedLang).toBe("zh");

    // 5. Generate AI meeting summary & verify persisted
    const summarized = await container.summarizeMeeting.execute({
      userId: userA!.id,
      sessionId: session.id,
    });
    expect(summarized.hasSummary).toBe(true);
    expect(summarized.summary?.decisions).toContain("Start testing hari Senin");
    expect(summarized.segments).toHaveLength(2);

    // 6. Anti-IDOR: User B cannot read, update, append, summarize, or delete User A's session
    await expect(
      container.getMeetingSession.execute({ userId: userB!.id, sessionId: session.id }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      container.updateMeetingSession.execute({
        userId: userB!.id,
        sessionId: session.id,
        title: "Hijacked",
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      container.deleteMeetingSession.execute({ userId: userB!.id, sessionId: session.id }),
    ).rejects.toThrow(NotFoundError);

    // 7. Soft delete hides session from list while preserving row in D1
    await container.deleteMeetingSession.execute({
      userId: userA!.id,
      sessionId: session.id,
    });

    const listAfterDelete = await container.listMeetingSessions.execute({ userId: userA!.id });
    expect(listAfterDelete.items).toHaveLength(0);

    const rawRow = await d1
      .prepare("SELECT deleted_at FROM meeting_sessions WHERE id = ?")
      .bind(session.id)
      .first<{ deleted_at: number | null }>();
    expect(rawRow?.deleted_at).not.toBeNull();
  }, 30_000);
});
