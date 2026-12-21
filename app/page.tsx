import { WorkspaceShell } from "@/src/components/lyrics/workspace-shell";
import { PUBLIC_WORKSPACE_ID } from "@/src/domain/entities/workspace";
import { createAppContainer } from "@/src/infrastructure/container";
import { toMeetingSessionSummaryDto } from "@/src/infrastructure/http/meeting-dtos";
import {
  toHistoryDetailDto,
  toHistorySummaryDto,
} from "@/src/infrastructure/http/problem-details";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export const dynamic = "force-dynamic";

interface HomePageProps {
  readonly searchParams: Promise<{
    readonly tab?: string;
    readonly song?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const container = createAppContainer(getRuntimeEnv());

  const [initialLyricsPage, initialMeetingsPage, initialSongDetail] = await Promise.all([
    container.listUserHistory.execute({
      userId: PUBLIC_WORKSPACE_ID,
      limit: 20,
    }),
    container.listMeetingSessions.execute({
      userId: PUBLIC_WORKSPACE_ID,
      limit: 20,
    }),
    params.song
      ? container.getUserHistoryItem
          .execute({
            userId: PUBLIC_WORKSPACE_ID,
            historyId: params.song,
          })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const initialTab = params.tab === "lyrics" || initialSongDetail ? "lyrics" : "translate";

  return (
    <WorkspaceShell
      initialTab={initialTab}
      initialHistory={initialLyricsPage.items.map(toHistorySummaryDto)}
      initialNextCursor={initialLyricsPage.nextCursor}
      initialHistoryTotalCount={initialLyricsPage.totalCount}
      initialSelectedSong={initialSongDetail ? toHistoryDetailDto(initialSongDetail) : null}
      initialMeetings={initialMeetingsPage.items.map(toMeetingSessionSummaryDto)}
      initialMeetingsNextCursor={initialMeetingsPage.nextCursor}
    />
  );
}
