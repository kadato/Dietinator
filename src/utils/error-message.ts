export function getErrorMessage(error: unknown, fallback?: string): string {
  if (typeof fallback === "string" && fallback.trim()) {
    return fallback
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }
  if (typeof error === "string" && error.trim()) {
    return error
  }
  return "Something went wrong."
}
