export function nodeErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  return typeof error.code === "string" ? error.code : undefined;
}

export function isNodeErrorCode(error: unknown, code: string) {
  return nodeErrorCode(error) === code;
}
