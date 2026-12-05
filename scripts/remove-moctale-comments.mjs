// One-shot codemod: remove the Moctale comment count (the only comments surface
// in the product) while leaving every other Moctale integration intact.
//
// Removed:
//   * MoctaleReview.comments (type + both parsers)
//   * the "💬 N Comments" badge on each review card
//   * test fixtures/expectations for that field
// Kept: reviews, verdicts, likes, review text, avatars, insights, trailers.
import { readFileSync, writeFileSync } from "node:fs";

function edit(file, transform) {
  const before = readFileSync(file, "utf8");
  const after = transform(before);
  if (after !== before) writeFileSync(file, after);
  console.log(`${file}: ${after === before ? "unchanged" : "rewritten"}`);
}

edit("src/lib/moctale.ts", (s) =>
  s
    // Type: drop the field.
    .replace(/\r?\n  likes: number;\r?\n  comments: number;/, "\n  likes: number;")
    // HTML parser: drop the regex and the assignment.
    .replace(
      /    const comments = piece\.match\(\r?\n      \/<span>💬 <!-- -->\(\[\\d,\]\+\)<!-- --> Comments<\\\/span>\/\r?\n    \)\?\.\[1\];\r?\n/,
      ""
    )
    .replace(/\r?\n      comments: Number\(\(comments \?\? "0"\)\.replace\(\/,…?\/g, ""\)\),/, "")
    .replace(/\r?\n      comments: Number\(\(comments \?\? "0"\)\.replace\(\/,\/g, ""\)\),/, "")
    // JSON parser: drop the count chain.
    .replace(
      /\r?\n      comments: reviewCount\(\r?\n        record\.comment_count \?\?\r?\n          record\.comments_count \?\?\r?\n          record\.comments \?\?\r?\n          record\.total_comments\r?\n      \),/,
      ""
    )
);

edit("src/components/reviews/MoctaleInsights.tsx", (s) =>
  s.replace(
    /\r?\n            <span className="inline-flex items-center gap-1">\r?\n              <span aria-hidden="true">💬<\/span>\r?\n              \{review\.comments\} Comments\r?\n            <\/span>/,
    ""
  )
);

for (const file of [
  "src/components/reviews/__tests__/moctale-insights.test.ts",
  "src/lib/__tests__/moctale-reviews.test.ts",
  "src/lib/__tests__/moctale.test.ts",
]) {
  edit(file, (s) =>
    s
      // Fixture/expectation entries.
      .replace(/^[ \t]*comments: \d+,[ \t]*\r?\n/gm, "")
      // Builder parameter + its type.
      .replace(/^[ \t]*comments,[ \t]*\r?\n/gm, "")
      .replace(/^[ \t]*comments: number;[ \t]*\r?\n/gm, "")
      // The rendered badge inside the HTML fixture.
      .replace(/^[ \t]*<span>💬 <!-- -->\$\{comments\}<!-- --> Comments<\/span>[ \t]*\r?\n/gm, "")
  );
}

// Report anything still referencing the removed surface.
for (const file of [
  "src/lib/moctale.ts",
  "src/components/reviews/MoctaleInsights.tsx",
  "src/components/reviews/__tests__/moctale-insights.test.ts",
  "src/lib/__tests__/moctale-reviews.test.ts",
  "src/lib/__tests__/moctale.test.ts",
]) {
  const hits = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line, index) => [index + 1, line])
    .filter(([, line]) => /review\.comments|\bcomments\b/.test(line));
  if (hits.length) console.log(`remaining in ${file}:`, hits);
}
