export function isDuplicateKeyError(error: unknown, field?: string): boolean {
  if (typeof error !== "object" || error === null) return false;

  const { code, keyPattern } = error as {
    code?: unknown;
    keyPattern?: Record<string, unknown>;
  };

  if (code !== 11000) return false;

  return field === undefined || (keyPattern !== undefined && field in keyPattern);
}