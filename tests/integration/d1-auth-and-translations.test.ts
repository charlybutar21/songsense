import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { PUBLIC_WORKSPACE_ID } from "@/src/domain/entities/workspace";
import type { LyricTranslatorPort } from "@/src/domain/ports";
import { createAppContainer } from "@/src/infrastructure/container";

describe("Cloudflare D1 integration: public shared lyrics library, deduplication, sorting & soft-delete", () => {
  let tempPersistDir: string;
  let disposeProxy: (() => Promise<void>) | undefined;
  let d1: D1Database;

  beforeAll(async () => {
    tempPersistDir = await fs.mkdtemp(path.join(os.tmpdir(), "voicesense-d1-lyrics-"));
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

  it("publishes translations to the shared public library with deduplication, multi-sort pagination & soft delete on real D1", async () => {
    const stubTranslator: LyricTranslatorPort = {
      translate: vi
        .fn()
        .mockResolvedValueOnce({
          detectedTitle: "Fix You",
          detectedArtist: "Coldplay",
          detectedReleaseYear: 2005,
          detectionConfidence: "high",
          lines: [
            { lineNo: 1, translation: "Cahaya akan menuntunmu pulang" },
            { lineNo: 2, translation: "Dan menghangatkan tulang-tulangmu" },
          ],
          songMeaning: {
            summary: "Lagu tentang menemani dan menguatkan orang tercinta melewati duka.",
            themes: ["Harapan", "Empati"],
            emotionalTone: "Hangat",
          },
          modelUsed: "gemini-2.5-flash",
        })
        .mockResolvedValueOnce({
          detectedTitle: "Dancing Queen",
          detectedArtist: "ABBA",
          detectedReleaseYear: 1976,
          detectionConfidence: "high",
          lines: [
            { lineNo: 1, translation: "Kamu bisa menari" },
            { lineNo: 2, translation: "Kamu bisa bergembira" },
          ],
          songMeaning: {
            summary: "Perayaan kebebasan dan keceriaan masa muda.",
            themes: ["Kebebasan", "Kegembiraan"],
            emotionalTone: "Ceria",
          },
          modelUsed: "gemini-2.5-flash",
        }),
    };

    const container = createAppContainer({ DB: d1 }, { translator: stubTranslator });

    // 1. Visitor A translates "Fix You" -> stored in shared public library
    const resultA = await container.translateLyrics.execute({
      userId: PUBLIC_WORKSPACE_ID,
      rawLyrics: "Lights will guide you home\nAnd ignite your bones",
      idempotencyKey: "pub-idem-1",
      rateLimitScope: "ip_visitor_a",
    });

    expect(resultA.created).toBe(true);
    expect(resultA.item.fromCache).toBe(false);
    expect(resultA.item.title).toBe("Fix You");
    expect(resultA.item.releaseYear).toBe(2005);
    expect(stubTranslator.translate).toHaveBeenCalledTimes(1);

    // 2. Visitor B submits identical lyrics -> shared catalog hit (0 extra AI calls!)
    const resultB = await container.translateLyrics.execute({
      userId: PUBLIC_WORKSPACE_ID,
      rawLyrics: "  LIGHTS WILL GUIDE YOU HOME\r\nand ignite your bones ",
      idempotencyKey: "pub-idem-2",
      rateLimitScope: "ip_visitor_b",
    });

    expect(resultB.created).toBe(false);
    expect(resultB.item.fromCache).toBe(true);
    expect(resultB.item.id).toBe(resultA.item.id);
    expect(stubTranslator.translate).toHaveBeenCalledTimes(1);

    // 3. Add second song by ABBA to verify server-side sorting & pagination
    const resultAbba = await container.translateLyrics.execute({
      userId: PUBLIC_WORKSPACE_ID,
      rawLyrics: "You can dance\nYou can jive",
      idempotencyKey: "pub-idem-3",
      rateLimitScope: "ip_visitor_b",
    });
    expect(resultAbba.item.artist).toBe("ABBA");

    // 4. Server-side artist_asc sort puts ABBA before Coldplay with accurate totalCount & offset cursor
    const page1 = await container.listUserHistory.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sort: "artist_asc",
      limit: 1,
    });
    expect(page1.totalCount).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0]?.artist).toBe("ABBA");
    expect(page1.nextCursor).toBe("offset:1");

    const page2 = await container.listUserHistory.execute({
      userId: PUBLIC_WORKSPACE_ID,
      sort: "artist_asc",
      cursor: page1.nextCursor!,
      limit: 1,
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0]?.artist).toBe("Coldplay");
    expect(page2.nextCursor).toBeNull();

    // 5. Metadata edit updates shared library entry cleanly
    const edited = await container.updateHistoryMetadata.execute({
      userId: PUBLIC_WORKSPACE_ID,
      historyId: resultA.item.id,
      title: "Fix You (Live)",
      artist: "Coldplay",
      releaseYear: 2006,
    });
    expect(edited.title).toBe("Fix You (Live)");
    expect(edited.releaseYear).toBe(2006);
    expect(edited.confidence).toBe("manual");

    // 6. Soft delete hides row from public library while preserving record in D1
    await container.deleteHistoryItem.execute({
      userId: PUBLIC_WORKSPACE_ID,
      historyId: resultA.item.id,
    });

    const listAfterDelete = await container.listUserHistory.execute({
      userId: PUBLIC_WORKSPACE_ID,
    });
    expect(listAfterDelete.totalCount).toBe(1);
    expect(listAfterDelete.items).toHaveLength(1);

    const rawRow = await d1
      .prepare("SELECT deleted_at FROM user_histories WHERE id = ?")
      .bind(resultA.item.id)
      .first<{ deleted_at: number | null }>();
    expect(rawRow?.deleted_at).not.toBeNull();
  }, 30_000);
});
