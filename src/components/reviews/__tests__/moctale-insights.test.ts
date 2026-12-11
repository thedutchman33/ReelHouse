// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import MoctaleInsights from "@/components/reviews/MoctaleInsights";
import type { MoctaleSnapshot } from "@/lib/moctale";

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SNAPSHOT: MoctaleSnapshot = {
  url: "https://www.moctale.in/content/spider-man-brand-new-day-2026",
  similarUrl:
    "https://www.moctale.in/content/spider-man-brand-new-day-2026/similar-vibe",
  title: "Spider-Man: Brand New Day",
  year: 2026,
  vibes: [
    { label: "Action", slug: "action", percent: 35, color: "#bd0010" },
    { label: "Drama", slug: "drama", percent: 20, color: "#7a503e" },
    { label: "Sci-Fi", slug: "sci-fi", percent: 10, color: "#00b1b8" },
  ],
  meter: {
    score: 60,
    top: {
      key: "go-for-it",
      label: "Go for it",
      percent: 59.8,
      color: "#00d391",
      votes: 19423,
    },
    buckets: [
      {
        key: "skip",
        label: "Skip",
        percent: 0.22,
        color: "#fe647e",
        votes: 71,
      },
      {
        key: "timepass",
        label: "Timepass",
        percent: 2.04,
        color: "#fcb700",
        votes: 664,
      },
      {
        key: "go-for-it",
        label: "Go for it",
        percent: 59.8,
        color: "#00d391",
        votes: 19423,
      },
      {
        key: "perfection",
        label: "Perfection",
        percent: 37.94,
        color: "#B048FF",
        votes: 12321,
      },
    ],
    totalVotes: 32479,
  },
};

describe("MoctaleInsights", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("renders the Vibe Chart and Moctale Meter without the reviews card", () => {
    act(() => {
      root.render(createElement(MoctaleInsights, { snapshot: SNAPSHOT }));
    });

    expect(container.textContent).toContain("Vibe Chart");
    expect(container.textContent).toContain("Moctale Meter");
    expect(container.textContent).toContain("19423/32479 Votes");
    expect(container.textContent).not.toContain("Top Reviews");
    expect(container.textContent).not.toContain("Aarav Sharma");
    expect(container.textContent).not.toContain("Find Similar Vibes");
    expect(container.textContent).not.toContain("Read reviews on Moctale");
    expect(container.querySelector("li")).toBeNull();
  });

  it("shows the hovered vibe in the donut centre, then the hovered meter vote", async () => {
    act(() => {
      root.render(createElement(MoctaleInsights, { snapshot: SNAPSHOT }));
    });

    // Top genre wins by default, exactly like Moctale's sorted slices.
    expect(container.textContent).toContain("Action35%");
    expect(container.textContent).toContain("19423/32479 Votes");

    const drama = container.querySelector<HTMLAnchorElement>(
      'a[aria-label="Drama genre: 20%"]'
    );
    expect(drama).not.toBeNull();

    act(() => {
      drama?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    expect(container.textContent).toContain("Drama20%");

    const perfection = Array.from(
      container.querySelectorAll<HTMLElement>("[aria-label]")
    ).find((el) => el.getAttribute("aria-label")?.startsWith("Perfection:"));
    expect(perfection).toBeTruthy();

    act(() => {
      perfection?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    expect(container.textContent).toContain("38%");
    expect(container.textContent).toContain("12321/32479 Votes");
  });

  it("keeps the centre value visible when a legend hover is interrupted", async () => {
    act(() => {
      root.render(createElement(MoctaleInsights, { snapshot: SNAPSHOT }));
    });

    const drama = container.querySelector<HTMLAnchorElement>(
      'a[aria-label="Drama genre: 20%"]'
    );
    expect(drama).not.toBeNull();

    act(() => {
      drama?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    });

    // Leave before the 150 ms crossfade completes, which used to cancel the
    // swap but leave the centre's fade flag stuck at opacity-0.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    act(() => {
      drama?.dispatchEvent(new Event("pointerout", { bubbles: true }));
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 220));
    });

    const centre = Array.from(
      container.querySelectorAll<HTMLAnchorElement>("a")
    ).find((element) => element.textContent === "Action35%");
    expect(centre).toBeTruthy();
    expect(centre?.className).not.toContain("opacity-0");
  });

  it("renders the meter without a vibe chart when genres are absent", () => {
    act(() => {
      root.render(
        createElement(MoctaleInsights, {
          snapshot: { ...SNAPSHOT, vibes: [] },
        })
      );
    });

    expect(container.textContent).toContain("Moctale Meter");
    expect(container.textContent).not.toContain("Vibe Chart");
    expect(container.textContent).not.toContain("Top Reviews");
    expect(container.textContent).toContain("19423/32479 Votes");
  });

  it("renders nothing when Moctale has no matching page", () => {
    act(() => {
      root.render(createElement(MoctaleInsights, { snapshot: null }));
    });

    expect(container.innerHTML).toBe("");
  });

  it("renders nothing for a release-only snapshot with no community votes", () => {
    act(() => {
      root.render(
        createElement(MoctaleInsights, {
          snapshot: {
            ...SNAPSHOT,
            meter: { ...SNAPSHOT.meter, totalVotes: 0 },
          },
        })
      );
    });

    expect(container.innerHTML).toBe("");
  });
});
