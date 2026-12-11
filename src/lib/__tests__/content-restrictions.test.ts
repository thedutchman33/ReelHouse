import { describe, expect, it } from "vitest";
import {
  isRestrictedMedia,
  restrictedContentResponse,
} from "../content-restrictions";

const url = (path: string) => new URL(path, "https://reelhouse.me");

describe("restricted content", () => {
  it("blocks the reported movie page, trailing slash and query string", () => {
    for (const path of [
      "/movie/1286656",
      "/movie/1286656/",
      "/movie/1286656?test=1",
    ]) {
      const response = restrictedContentResponse(url(path));
      expect(response?.status).toBe(410);
      expect(response?.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("blocks the matching watch page so no player can mount", () => {
    const response = restrictedContentResponse(url("/watch/movie/1286656"));
    expect(response?.status).toBe(410);
    expect(response?.headers.get("cache-control")).toBe("no-store");
  });

  it("does not block other titles, other types or the homepage", () => {
    for (const path of [
      "/",
      "/movie/1286657",
      "/movie/12866560",
      "/tv/1286656",
      "/movie/603",
    ]) {
      expect(restrictedContentResponse(url(path))).toBeNull();
    }
  });

  it("blocks the movie detail API, with and without a trailing slash/query", () => {
    for (const path of [
      "/api/media/movie/1286656",
      "/api/media/movie/1286656/",
      "/api/media/movie/1286656?test=1",
    ]) {
      const response = restrictedContentResponse(url(path));
      expect(response?.status).toBe(410);
      expect(response?.headers.get("cache-control")).toBe("no-store");
      expect(response?.headers.get("content-type")).toContain("application/json");
    }
  });

  it("blocks the playback resolver, watch plan and Moctale snapshot", () => {
    for (const path of [
      "/api/playback?type=movie&id=1286656",
      "/api/watch-plan?type=movie&id=1286656&s=1&e=1",
      "/api/moctale/snapshot?type=movie&id=1286656",
    ]) {
      expect(restrictedContentResponse(url(path))?.status).toBe(410);
    }
  });

  it("leaves the same endpoints working for unrelated ids", () => {
    for (const path of [
      "/api/media/movie/603",
      "/api/playback?type=movie&id=603",
      "/api/watch-plan?type=movie&id=603",
      "/api/moctale/snapshot?type=movie&id=603",
      "/api/media/tv/1286656",
    ]) {
      expect(restrictedContentResponse(url(path))).toBeNull();
    }
  });

  it("never exposes the complaint details in the response body", async () => {
    const page = restrictedContentResponse(url("/movie/1286656"));
    const api = restrictedContentResponse(url("/api/media/movie/1286656"));
    const body = `${await page?.text()} ${await api?.text()}`;
    expect(body).not.toContain("DMCA");
    expect(body).not.toContain("14397248f2a1fe98");
  });

  it("normalises numeric ids for the registry lookup", () => {
    expect(isRestrictedMedia("movie", 1286656)).toBe(true);
    expect(isRestrictedMedia("movie", "01286656")).toBe(true);
    expect(isRestrictedMedia("movie", 1286657)).toBe(false);
    expect(isRestrictedMedia("tv", 1286656)).toBe(false);
  });
});
