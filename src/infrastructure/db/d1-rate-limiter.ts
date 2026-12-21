import { and, count, eq, gte, lt } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { RateLimitError } from "@/src/domain/errors/domain-error";
import type { ClockPort, IdGeneratorPort, RateLimiterPort } from "@/src/domain/ports";
import { dbSchema, rateLimitEvents } from "@/src/infrastructure/db/schema";

export class D1RateLimiter implements RateLimiterPort {
  constructor(
    private readonly db: DrizzleD1Database<typeof dbSchema>,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  public async consumeOrThrow(params: {
    readonly userId: string;
    readonly action: string;
    readonly maxRequests: number;
    readonly windowSeconds: number;
  }): Promise<void> {
    const now = this.clock.now();
    const windowStart = new Date(now.getTime() - params.windowSeconds * 1000);

    const rows = await this.db
      .select({ total: count() })
      .from(rateLimitEvents)
      .where(
        and(
          eq(rateLimitEvents.userId, params.userId),
          eq(rateLimitEvents.action, params.action),
          gte(rateLimitEvents.createdAt, windowStart),
        ),
      );

    const currentCount = rows[0]?.total ?? 0;
    if (currentCount >= params.maxRequests) {
      throw new RateLimitError(
        `Kamu mencapai batas ${params.maxRequests} terjemahan baru dalam satu jam terakhir untuk menjaga kuota gratis bersama. Lagu yang sudah pernah diterjemahkan tetap dapat dibuka kapan saja.`,
        Math.min(params.windowSeconds, 300),
      );
    }

    await this.db.insert(rateLimitEvents).values({
      id: this.idGenerator.nextId(),
      userId: params.userId,
      action: params.action,
      createdAt: now,
    });

    // Opportunistically prune expired events for this user to keep D1 lean.
    await this.db
      .delete(rateLimitEvents)
      .where(
        and(
          eq(rateLimitEvents.userId, params.userId),
          eq(rateLimitEvents.action, params.action),
          lt(rateLimitEvents.createdAt, windowStart),
        ),
      );
  }
}
