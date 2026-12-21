import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { PUBLIC_WORKSPACE_ID } from "@/src/domain/entities/workspace";
import type { MeetingSummarizerPort, SpeechInterpreterPort } from "@/src/domain/ports";
import { createAppContainer } from "@/src/infrastructure/container";

const SAMPLE_WAV_B64 = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

describe("Cloudflare D1 integration: public Live Translate sessions, segments, idempotency & summary", () => {
  let tempPersistDir: string;
  let disposeProxy: (() => Promise<void>) | undefined;
  let d1: D1Database;

  beforeAll(async () => {
    tempPersistDir = await fs.mkdtemp(path.join(os.tmpdir(), "voicesense-live-d1-"));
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

  it("supports end-to-end public Live Translate workflow on real D1", async () => {
    const stubInterpreter: SpeechInterpreterPort = {
      interpret: vi.fn().mockResolvedValueOnce({
        isSpeech: true,
        detectedLang: "zh",
        originalText: "下周我们开始测试新的支付接口。",
        romanization: "Xià zhōu wǒmen kāishǐ cèshì xīn de zhīfù jiēkǒu.",
        translatedText: "Minggu depan kita mulai menguji antarmuka pembayaran baru.",
        modelUsed: "gemini-2.5-flash",
      }),
      translateText: vi.fn().mockResolvedValueOnce({
        isSpeech: true,
        detectedLang: "id",
        originalText: "Baik, tim kami siap hari Senin.",
        romanization: "Hǎo de, wǒmen de tuánduì zhōuyī zhǔnbèi hǎo.",
        translatedText: "好的，我们的团队周一准备好。",
        modelUsed: "gemini-2.5-flash",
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
        modelUsed: "gemini-2.5-flash",
      }),
    };

    const container = createAppContainer(
      { DB: d1 },
      {
        speechInterpreter: stubInterpreter,
        meetingSummarizer: stubSummarizer,
      },
    );

    // 1. Create a public Live Translate session
    const session = await container.createMeetingSession.execute({
      userId: PUBLIC_WORKSPACE_ID,
      title: "Shenzhen Vendor Sync",
      sourceLang: "zh",
      targetLang: "id",
      directionMode: "two_way",
    });
    expect(session.title).toBe("Shenzhen Vendor Sync");
    expect(session.segmentCount).toBe(0);

    // 2. Append 1st segment (Audio mode) with idempotency key
    const first = await container.interpretMeetingAudio.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sessionId: session.id,
      audioBase64: SAMPLE_WAV_B64,
      mimeType: "audio/wav",
      audioSource: "tab",
      durationMs: 3200,
      idempotencyKey: "seg-idem-1",
      rateLimitScope: "ip_test_1",
    });
    expect(first.created).toBe(true);
    expect(first.segment?.sequenceNo).toBe(1);
    expect(first.segment?.romanization).toContain("zhīfù");

    // 3. Replaying same idempotency key does NOT call AI again
    const replay = await container.interpretMeetingAudio.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sessionId: session.id,
      audioBase64: SAMPLE_WAV_B64,
      mimeType: "audio/wav",
      audioSource: "tab",
      durationMs: 3200,
      idempotencyKey: "seg-idem-1",
      rateLimitScope: "ip_test_1",
    });
    expect(replay.created).toBe(false);
    expect(replay.segment?.id).toBe(first.segment?.id);
    expect(stubInterpreter.interpret).toHaveBeenCalledTimes(1);

    // 4. Append 2nd segment (Fast text mode) and verify rolling context was passed
    const second = await container.interpretMeetingAudio.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sessionId: session.id,
      transcriptText: "Baik, tim kami siap hari Senin.",
      detectedLang: "id",
      audioSource: "mic",
      durationMs: 1100,
      idempotencyKey: "seg-idem-2",
      rateLimitScope: "ip_test_1",
    });
    expect(second.created).toBe(true);
    expect(second.segment?.sequenceNo).toBe(2);
    const secondCallArg = vi.mocked(stubInterpreter.translateText!).mock.calls[0]?.[0];
    expect(secondCallArg?.recentContext).toHaveLength(1);
    expect(secondCallArg?.recentContext[0]?.detectedLang).toBe("zh");

    // 5. Generate AI session summary & verify persisted
    const summarized = await container.summarizeMeeting.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sessionId: session.id,
      rateLimitScope: "ip_test_1",
    });
    expect(summarized.hasSummary).toBe(true);
    expect(summarized.summary?.decisions).toContain("Start testing hari Senin");
    expect(summarized.segments).toHaveLength(2);

    // 6. Soft delete hides session from public archive while preserving row in D1
    await container.deleteMeetingSession.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sessionId: session.id,
    });

    const listAfterDelete = await container.listMeetingSessions.execute({
      userId: PUBLIC_WORKSPACE_ID,
    });
    expect(listAfterDelete.items).toHaveLength(0);

    const rawRow = await d1
      .prepare("SELECT deleted_at FROM meeting_sessions WHERE id = ?")
      .bind(session.id)
      .first<{ deleted_at: number | null }>();
    expect(rawRow?.deleted_at).not.toBeNull();
  }, 30_000);
});
