import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { NotFoundError } from "@/src/domain/errors/domain-error";
import type { LyricTranslatorPort } from "@/src/domain/ports";
import { createAppContainer } from "@/src/infrastructure/container";

function extractCookieHeader(response: Response): string {
  const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = typeof getSetCookie === "function"
    ? getSetCookie.call(response.headers)
    : [response.headers.get("set-cookie")].filter((c): c is string => Boolean(c));

  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("Cloudflare D1 integration: Better Auth + multi-user catalog & history isolation", () => {
  let tempPersistDir: string;
  let disposeProxy: (() => Promise<void>) | undefined;
  let d1: D1Database;

  beforeAll(async () => {
    tempPersistDir = await fs.mkdtemp(path.join(os.tmpdir(), "songsense-d1-test-"));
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

  it("registers & authenticates multiple users via Better Auth and enforces tenant isolation & shared catalog dedup on real D1", async () => {
    const stubTranslator: LyricTranslatorPort = {
      translate: vi.fn().mockResolvedValue({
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
          emotionalTone: "Hangat dan mengharukan",
        },
        modelUsed: "gemini-2.5-flash",
      }),
    };

    const container = createAppContainer(
      {
        DB: d1,
        BETTER_AUTH_SECRET: "integration-test-secret-with-more-than-32-characters",
        BETTER_AUTH_URL: "http://localhost:5173",
      },
      { translator: stubTranslator },
    );

    // 1. Register User A via Better Auth HTTP handler
    const signUpARes = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Raka Pratama",
          email: "raka@example.test",
          password: "StrongPassword123!",
        }),
      }),
    );

    expect(signUpARes.status).toBe(200);
    const setCookieA = signUpARes.headers.get("set-cookie") ?? "";
    expect(setCookieA.toLowerCase()).toContain("httponly");

    const cookieHeaderA = extractCookieHeader(signUpARes);
    const userA = await container.authSession.getSessionUser(
      new Headers({ cookie: cookieHeaderA }),
    );
    expect(userA).not.toBeNull();
    expect(userA?.email).toBe("raka@example.test");

    // 2. Verify sign-in fails with wrong password and succeeds with right password (WebCrypto PBKDF2)
    const badLogin = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "raka@example.test",
          password: "WrongPassword999!",
        }),
      }),
    );
    expect(badLogin.status).toBeGreaterThanOrEqual(400);

    const goodLogin = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "raka@example.test",
          password: "StrongPassword123!",
        }),
      }),
    );
    expect(goodLogin.status).toBe(200);

    // 3. Register User B
    const signUpBRes = await container.auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Nadia Putri",
          email: "nadia@example.test",
          password: "AnotherStrongPassword123!",
        }),
      }),
    );
    expect(signUpBRes.status).toBe(200);
    const userB = await container.authSession.getSessionUser(
      new Headers({ cookie: extractCookieHeader(signUpBRes) }),
    );
    expect(userB).not.toBeNull();

    // 4. User A translates lyrics -> stored in real D1 catalog & user_histories
    const lyrics = "Lights will guide you home\nAnd ignite your bones";
    const resultA = await container.translateLyrics.execute({
      userId: userA!.id,
      rawLyrics: lyrics,
      idempotencyKey: "d1-idem-a-1",
    });

    expect(resultA.created).toBe(true);
    expect(resultA.item.fromCache).toBe(false);
    expect(resultA.item.title).toBe("Fix You");
    expect(resultA.item.releaseYear).toBe(2005);
    expect(stubTranslator.translate).toHaveBeenCalledTimes(1);

    // 5. User B submits identical lyrics -> shared D1 catalog hit (0 extra AI calls!)
    const resultB = await container.translateLyrics.execute({
      userId: userB!.id,
      rawLyrics: "  LIGHTS WILL GUIDE YOU HOME\r\nand ignite your bones ",
      idempotencyKey: "d1-idem-b-1",
    });

    expect(resultB.created).toBe(false);
    expect(resultB.item.fromCache).toBe(true);
    expect(resultB.item.translationId).toBe(resultA.item.translationId);
    expect(resultB.item.id).not.toBe(resultA.item.id);
    expect(stubTranslator.translate).toHaveBeenCalledTimes(1);

    // 6. Search, sort, totalCount & list isolation
    const listA = await container.listUserHistory.execute({
      userId: userA!.id,
      query: "coldplay",
      sort: "artist_asc",
      limit: 10,
    });
    expect(listA.items).toHaveLength(1);
    expect(listA.totalCount).toBe(1);
    expect(listA.nextCursor).toBeNull();
    expect(listA.items[0]?.id).toBe(resultA.item.id);

    // 7. Anti-IDOR on real D1: User A cannot read, edit, or delete User B's history
    await expect(
      container.getUserHistoryItem.execute({ userId: userA!.id, historyId: resultB.item.id }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      container.updateHistoryMetadata.execute({
        userId: userA!.id,
        historyId: resultB.item.id,
        title: "Unauthorized Edit",
        artist: "Nobody",
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      container.deleteHistoryItem.execute({ userId: userA!.id, historyId: resultB.item.id }),
    ).rejects.toThrow(NotFoundError);

    // 8. User A custom edit does not mutate User B's view
    const editedA = await container.updateHistoryMetadata.execute({
      userId: userA!.id,
      historyId: resultA.item.id,
      title: "Fix You (Live)",
      artist: "Coldplay",
      releaseYear: 2006,
    });
    expect(editedA.title).toBe("Fix You (Live)");
    expect(editedA.releaseYear).toBe(2006);
    expect(editedA.confidence).toBe("manual");

    const fetchedB = await container.getUserHistoryItem.execute({
      userId: userB!.id,
      historyId: resultB.item.id,
    });
    expect(fetchedB.title).toBe("Fix You");
    expect(fetchedB.releaseYear).toBe(2005);
    expect(fetchedB.confidence).toBe("high");

    // 9. Soft delete hides row from active queries while preserving record in D1
    await container.deleteHistoryItem.execute({
      userId: userA!.id,
      historyId: resultA.item.id,
    });

    const listAAfterDelete = await container.listUserHistory.execute({ userId: userA!.id });
    expect(listAAfterDelete.items).toHaveLength(0);

    const rawRow = await d1
      .prepare("SELECT deleted_at FROM user_histories WHERE id = ?")
      .bind(resultA.item.id)
      .first<{ deleted_at: number | null }>();
    expect(rawRow?.deleted_at).not.toBeNull();
  }, 30_000);
});
