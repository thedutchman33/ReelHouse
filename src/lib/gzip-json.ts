// Snapshots are bundled gzip+base64 rather than plain JSON objects: a 73 KB
// object literal costs ~20 ms of module startup in a fresh Workers isolate,
// while the 5 KB compressed string is almost free and is only inflated when the
// fallback is actually needed.
export async function gunzipJson<T>(base64: string): Promise<T> {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as T;
}
