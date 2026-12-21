import { LEGACY_UNKNOWN_ARTIST, UNKNOWN_ARTIST } from "@/src/domain/entities/translation";

export type HistorySortOption = "recent" | "artist_asc" | "title_asc" | "year_desc";
export type HistoryViewMode = "grouped" | "list";
export type HistoryPageSize = 10 | 20 | 50;

export const HISTORY_SORT_OPTIONS: readonly {
  readonly value: HistorySortOption;
  readonly label: string;
}[] = [
  { value: "recent", label: "Recent" },
  { value: "artist_asc", label: "Artist (A–Z)" },
  { value: "title_asc", label: "Title (A–Z)" },
  { value: "year_desc", label: "Release Year" },
];

export const HISTORY_PAGE_SIZE_OPTIONS: readonly HistoryPageSize[] = [10, 20, 50];
export const DEFAULT_HISTORY_PAGE_SIZE: HistoryPageSize = 20;
export const DEFAULT_PER_ARTIST_VISIBLE_CAP = 5;
export const AUTO_COLLAPSE_ARTIST_THRESHOLD = 6;

export interface OrganizableHistoryItem {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly releaseYear: number | null;
  readonly updatedAt: string;
}

export interface ArtistHistoryGroup<T extends OrganizableHistoryItem> {
  readonly artistKey: string;
  readonly artistLabel: string;
  readonly isUnknownArtist: boolean;
  readonly items: readonly T[];
  readonly latestUpdatedAtMs: number;
  readonly latestReleaseYear: number | null;
}

export function parseHistorySort(raw?: string | null): HistorySortOption {
  if (raw === "artist_asc" || raw === "title_asc" || raw === "year_desc" || raw === "recent") {
    return raw;
  }
  return "recent";
}

export function parseHistoryPageSize(raw?: number | string | null): HistoryPageSize {
  const num = typeof raw === "string" ? Number.parseInt(raw, 10) : raw;
  if (num === 10 || num === 20 || num === 50) {
    return num;
  }
  return DEFAULT_HISTORY_PAGE_SIZE;
}

export function normalizeArtistKey(artist: string): {
  readonly key: string;
  readonly label: string;
  readonly isUnknown: boolean;
} {
  const cleaned = artist.trim().replace(/\s+/g, " ");
  const lowered = cleaned.toLowerCase();
  if (
    !cleaned ||
    lowered === UNKNOWN_ARTIST.toLowerCase() ||
    lowered === LEGACY_UNKNOWN_ARTIST.toLowerCase()
  ) {
    return {
      key: "__unknown__",
      label: UNKNOWN_ARTIST,
      isUnknown: true,
    };
  }
  return {
    key: lowered,
    label: cleaned,
    isUnknown: false,
  };
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, "id", { sensitivity: "base", numeric: true });
}

function toTimestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortHistoryItems<T extends OrganizableHistoryItem>(
  items: readonly T[],
  sortBy: HistorySortOption,
): readonly T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sortBy) {
      case "artist_asc": {
        const artistA = normalizeArtistKey(a.artist);
        const artistB = normalizeArtistKey(b.artist);
        if (artistA.isUnknown !== artistB.isUnknown) {
          return artistA.isUnknown ? 1 : -1;
        }
        const byArtist = compareText(artistA.label, artistB.label);
        if (byArtist !== 0) return byArtist;
        const byTitle = compareText(a.title, b.title);
        if (byTitle !== 0) return byTitle;
        return toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt);
      }

      case "title_asc": {
        const byTitle = compareText(a.title, b.title);
        if (byTitle !== 0) return byTitle;
        return compareText(a.artist, b.artist);
      }

      case "year_desc": {
        const yearA = a.releaseYear ?? -1;
        const yearB = b.releaseYear ?? -1;
        if (yearA !== yearB) return yearB - yearA;
        const byTitle = compareText(a.title, b.title);
        if (byTitle !== 0) return byTitle;
        return toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt);
      }

      case "recent":
      default: {
        const diff = toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt);
        if (diff !== 0) return diff;
        return compareText(a.title, b.title);
      }
    }
  });
  return copy;
}

/**
 * Groups songs by normalized artist name while preserving best-practice ordering
 * for both artist groups and songs within each artist.
 * Unknown artists are always placed cleanly at the bottom.
 */
export function groupHistoryByArtist<T extends OrganizableHistoryItem>(
  items: readonly T[],
  sortBy: HistorySortOption,
): readonly ArtistHistoryGroup<T>[] {
  const map = new Map<
    string,
    {
      artistKey: string;
      artistLabel: string;
      isUnknownArtist: boolean;
      items: T[];
      latestUpdatedAtMs: number;
      latestReleaseYear: number | null;
    }
  >();

  for (const item of items) {
    const norm = normalizeArtistKey(item.artist);
    const updatedMs = toTimestampMs(item.updatedAt);
    const existing = map.get(norm.key);
    if (existing) {
      existing.items.push(item);
      if (updatedMs > existing.latestUpdatedAtMs) {
        existing.latestUpdatedAtMs = updatedMs;
      }
      if (
        item.releaseYear !== null &&
        (existing.latestReleaseYear === null || item.releaseYear > existing.latestReleaseYear)
      ) {
        existing.latestReleaseYear = item.releaseYear;
      }
    } else {
      map.set(norm.key, {
        artistKey: norm.key,
        artistLabel: norm.label,
        isUnknownArtist: norm.isUnknown,
        items: [item],
        latestUpdatedAtMs: updatedMs,
        latestReleaseYear: item.releaseYear,
      });
    }
  }

  const innerSort: HistorySortOption = sortBy === "artist_asc" ? "title_asc" : sortBy;

  const groups: ArtistHistoryGroup<T>[] = Array.from(map.values()).map((group) => ({
    ...group,
    items: sortHistoryItems(group.items, innerSort),
  }));

  groups.sort((a, b) => {
    if (a.isUnknownArtist !== b.isUnknownArtist) {
      return a.isUnknownArtist ? 1 : -1;
    }
    if (sortBy === "recent") {
      if (a.latestUpdatedAtMs !== b.latestUpdatedAtMs) {
        return b.latestUpdatedAtMs - a.latestUpdatedAtMs;
      }
      return compareText(a.artistLabel, b.artistLabel);
    }
    if (sortBy === "year_desc") {
      const yearA = a.latestReleaseYear ?? -1;
      const yearB = b.latestReleaseYear ?? -1;
      if (yearA !== yearB) return yearB - yearA;
      return compareText(a.artistLabel, b.artistLabel);
    }
    return compareText(a.artistLabel, b.artistLabel);
  });

  return groups;
}
