import { stat } from "node:fs/promises";
import { expect, test } from "vitest";
import { FILMS } from "../src/content/films";

const MOST_BYTES = 2_000_000;

test("every film is there for a laptop and for a phone, with its still, and small enough to load", async () => {
  for (const { id } of FILMS) for (const shape of ["", "-tall"]) for (const kind of ["mp4", "webp"]) {
    const { size } = await stat(new URL(`../public/films/${id}${shape}.${kind}`, import.meta.url));
    expect(size, `${id}${shape}.${kind}`).toBeGreaterThan(1000);
    expect(size, `${id}${shape}.${kind}`).toBeLessThan(MOST_BYTES);
  }
});
