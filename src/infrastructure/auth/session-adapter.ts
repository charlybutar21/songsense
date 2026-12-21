import type { AuthenticatedUser, AuthSessionPort } from "@/src/domain/ports";
import type { AppAuth } from "@/src/infrastructure/auth/better-auth.factory";

export class BetterAuthSessionAdapter implements AuthSessionPort {
  constructor(private readonly auth: AppAuth) {}

  public async getSessionUser(headers: Headers): Promise<AuthenticatedUser | null> {
    const result = await this.auth.api.getSession({ headers });
    if (!result?.user) {
      return null;
    }

    return {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
    };
  }
}
