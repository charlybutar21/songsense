import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/src/components/lyrics/workspace-shell";
import { createAppContainer } from "@/src/infrastructure/container";
import { toHistorySummaryDto } from "@/src/infrastructure/http/problem-details";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const reqHeaders = await headers();
  const container = createAppContainer(getRuntimeEnv());
  const sessionUser = await container.authSession.getSessionUser(reqHeaders);

  if (!sessionUser) {
    redirect("/login");
  }

  const initialPage = await container.listUserHistory.execute({
    userId: sessionUser.id,
    limit: 20,
  });

  return (
    <WorkspaceShell
      user={sessionUser}
      initialHistory={initialPage.items.map(toHistorySummaryDto)}
      initialNextCursor={initialPage.nextCursor}
    />
  );
}
