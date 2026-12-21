const SENSITIVE_KEY_PATTERN = /(password|token|secret|cookie|authorization|apikey|api_key|email)/i;

export type LogLevel = "info" | "warn" | "error";

export function logStructured(
  level: LogLevel,
  message: string,
  context?: Readonly<Record<string, unknown>>,
): void {
  const sanitizedContext = context ? redactObject(context) : undefined;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(sanitizedContext ? { context: sanitizedContext } : {}),
  };

  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

function redactObject(obj: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = "[REDACTED]";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = redactObject(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}
