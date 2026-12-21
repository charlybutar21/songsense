import type { SongLookupCandidate } from "@/src/domain/entities/translation";
import type { SongLookupPort } from "@/src/domain/ports";

const LRCLIB_SEARCH_URL = "https://lrclib.net/api/search";
const LOOKUP_TIMEOUT_MS = 1_500;

interface LrclibItem {
  readonly trackName?: string;
  readonly artistName?: string;
}

export class LrclibLookupAdapter implements SongLookupPort {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  public async findCandidates(snippets: readonly string[]): Promise<readonly SongLookupCandidate[]> {
    const query = snippets.slice(0, 2).join(" ").trim();
    if (query.length < 8) {
      return [];
    }

    const url = `${LRCLIB_SEARCH_URL}?q=${encodeURIComponent(query.slice(0, 140))}`;

    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "SongSense/1.0 (https://songsense.charlymicolas21.workers.dev)",
        },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      });

      if (!response.ok) {
        return [];
      }

      const raw = (await response.json()) as unknown;
      if (!Array.isArray(raw)) {
        return [];
      }

      const seen = new Set<string>();
      const results: SongLookupCandidate[] = [];

      for (const item of raw as LrclibItem[]) {
        const title = item.trackName?.trim();
        const artist = item.artistName?.trim();
        if (!title || !artist) continue;

        const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);

        results.push({ title, artist, source: "lrclib" });
        if (results.length >= 3) break;
      }

      return results;
    } catch {
      // Fail-open so external metadata latency never slows down or breaks translation.
      return [];
    }
  }
}
