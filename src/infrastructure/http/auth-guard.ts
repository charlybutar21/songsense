import { UnauthorizedError } from "@/src/domain/errors/domain-error";
import type { AuthenticatedUser } from "@/src/domain/ports";
import { createAppContainer, type AppContainer } from "@/src/infrastructure/container";
import { getRuntimeEnv } from "@/src/infrastructure/runtime-env";

export async function getRequestContext(request: Request): Promise<{
  readonly container: AppContainer;
  readonly user: AuthenticatedUser;
}> {
  const origin = new URL(request.url).origin;
  const container = createAppContainer(getRuntimeEnv(), { requestOrigin: origin });
  const user = await container.authSession.getSessionUser(request.headers);

  if (!user) {
    throw new UnauthorizedError();
  }

  return { container, user };
}
