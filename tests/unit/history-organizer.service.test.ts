import { describe, expect, it } from "vitest";
import { UNKNOWN_ARTIST } from "@/src/domain/entities/translation";
import {
  groupHistoryByArtist,
  parseHistoryPageSize,
  parseHistorySort,
  sortHistoryItems,
  type OrganizableHistoryItem,
} from "@/src/domain/services/history-organizer.service";

const SAMPLE_SONGS: readonly OrganizableHistoryItem[] = [
  {
    id: "1",
    title: "Take Me to Your Heart",
    artist: "Michael Learns to Rock",
    releaseYear: 2004,
    updatedAt: "2026-12-21T10:00:00.000Z",
  },
  {
    id: "2",
    title: "Thank You for the Music",
    artist: "ABBA",
    releaseYear: 1977,
    updatedAt: "2026-12-21T11:00:00.000Z",
  },
  {
    id: "3",
    title: "Dancing Queen",
    artist: "abba ",
    releaseYear: 1976,
    updatedAt: "2026-12-21T09:00:00.000Z",
  },
  {
    id: "4",
    title: "Mystery Track",
    artist: UNKNOWN_ARTIST,
    releaseYear: null,
    updatedAt: "2026-12-21T12:00:00.000Z",
  },
  {
    id: "5",
    title: "Anaheim",
    artist: "NIKI",
    releaseYear: 2022,
    updatedAt: "2026-12-21T11:30:00.000Z",
  },
];

describe("history-organizer.service", () => {
  it("groups songs by case-insensitive trimmed artist name and places unknown artists last", () => {
    const groups = groupHistoryByArtist(SAMPLE_SONGS, "artist_asc");

    expect(groups.map((g) => g.artistLabel)).toEqual([
      "ABBA",
      "Michael Learns to Rock",
      "NIKI",
      UNKNOWN_ARTIST,
    ]);
    expect(groups[0]?.items.map((i) => i.title)).toEqual([
      "Dancing Queen",
      "Thank You for the Music",
    ]);
    expect(groups[groups.length - 1]?.isUnknownArtist).toBe(true);
  });

  it("orders artist groups by latest updatedAt when sortBy is recent (still keeping unknown artist last)", () => {
    const groups = groupHistoryByArtist(SAMPLE_SONGS, "recent");
    expect(groups.map((g) => g.artistLabel)).toEqual([
      "NIKI",
      "ABBA",
      "Michael Learns to Rock",
      UNKNOWN_ARTIST,
    ]);
    // Within ABBA, newest updated song appears first
    expect(groups[1]?.items.map((i) => i.id)).toEqual(["2", "3"]);
  });

  it("sorts flat items cleanly across recent, artist_asc, title_asc, and year_desc", () => {
    expect(sortHistoryItems(SAMPLE_SONGS, "recent").map((s) => s.id)).toEqual([
      "4",
      "5",
      "2",
      "1",
      "3",
    ]);
    expect(sortHistoryItems(SAMPLE_SONGS, "artist_asc").map((s) => s.id)).toEqual([
      "3",
      "2",
      "1",
      "5",
      "4",
    ]);
    expect(sortHistoryItems(SAMPLE_SONGS, "title_asc").map((s) => s.id)).toEqual([
      "5",
      "3",
      "4",
      "1",
      "2",
    ]);
    expect(sortHistoryItems(SAMPLE_SONGS, "year_desc").map((s) => s.id)).toEqual([
      "5",
      "1",
      "2",
      "3",
      "4",
    ]);
  });

  it("parses sort and page size safely with sensible defaults", () => {
    expect(parseHistorySort("artist_asc")).toBe("artist_asc");
    expect(parseHistorySort("invalid")).toBe("recent");
    expect(parseHistoryPageSize(10)).toBe(10);
    expect(parseHistoryPageSize("50")).toBe(50);
    expect(parseHistoryPageSize(999)).toBe(20);
  });
});
