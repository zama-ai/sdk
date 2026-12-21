/** Return a greeting string, defaulting to `"hello world"`. */
export function helloWorld(name?: string): string {
  const trimmed = name?.trim();
  return trimmed ? `hello ${trimmed}` : "hello world";
}
