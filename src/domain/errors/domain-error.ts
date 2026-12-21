export interface DomainErrorOptions {
  readonly code: string;
  readonly status: number;
  readonly title: string;
  readonly detail: string;
  readonly retryAfterSeconds?: number;
  readonly retryable?: boolean;
  readonly fieldErrors?: Readonly<Record<string, string>>;
}

export class DomainError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly title: string;
  public readonly detail: string;
  public readonly retryAfterSeconds?: number;
  public readonly retryable: boolean;
  public readonly fieldErrors?: Readonly<Record<string, string>>;

  constructor(options: DomainErrorOptions) {
    super(options.detail);
    this.name = new.target.name;
    this.code = options.code;
    this.status = options.status;
    this.title = options.title;
    this.detail = options.detail;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.retryable = options.retryable ?? false;
    this.fieldErrors = options.fieldErrors;
  }
}

export class ValidationError extends DomainError {
  constructor(detail: string, fieldErrors?: Readonly<Record<string, string>>) {
    super({
      code: "VALIDATION_ERROR",
      status: 400,
      title: "Invalid input",
      detail,
      fieldErrors,
    });
  }
}

export class UnauthorizedError extends DomainError {
  constructor(detail = "Authentication required.") {
    super({
      code: "UNAUTHORIZED",
      status: 401,
      title: "Unauthorized",
      detail,
    });
  }
}

export class NotFoundError extends DomainError {
  constructor(detail = "Requested item was not found.") {
    super({
      code: "NOT_FOUND",
      status: 404,
      title: "Not found",
      detail,
    });
  }
}

export class RateLimitError extends DomainError {
  constructor(detail: string, retryAfterSeconds = 60) {
    super({
      code: "RATE_LIMIT_EXCEEDED",
      status: 429,
      title: "Rate limit reached",
      detail,
      retryAfterSeconds,
      retryable: true,
    });
  }
}

export class AiProviderError extends DomainError {
  constructor(
    detail: string,
    options?: {
      readonly status?: number;
      readonly code?: string;
      readonly retryable?: boolean;
      readonly retryAfterSeconds?: number;
    },
  ) {
    super({
      code: options?.code ?? "AI_PROVIDER_ERROR",
      status: options?.status ?? 502,
      title: "AI service temporarily unavailable",
      detail,
      retryable: options?.retryable ?? true,
      retryAfterSeconds: options?.retryAfterSeconds,
    });
  }
}

export class LineAlignmentError extends DomainError {
  public readonly missingLineNumbers: readonly number[];

  constructor(missingLineNumbers: readonly number[], detail?: string) {
    super({
      code: "LINE_ALIGNMENT_MISMATCH",
      status: 502,
      title: "Line alignment mismatch",
      detail:
        detail ??
        `Incomplete translation alignment for lines: ${missingLineNumbers.slice(0, 10).join(", ")}.`,
      retryable: true,
    });
    this.missingLineNumbers = missingLineNumbers;
  }
}
