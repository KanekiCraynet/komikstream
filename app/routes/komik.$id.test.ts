import { beforeEach, describe, expect, it, vi } from "vitest";

const findChapter = vi.fn();
const findManga = vi.fn();
vi.mock("~/lib/db.server", () => ({
  prisma: {
    komikChapter: { findUnique: (...a: unknown[]) => findChapter(...a) },
    komik: { findFirst: (...a: unknown[]) => findManga(...a) },
  },
}));

import { loader } from "./komik.$id";

const args = (id: string) =>
  ({ params: { id }, request: new Request(`https://kuromanga.id/komik/${id}`) }) as never;

describe("/komik/:id legacy resolver", () => {
  beforeEach(() => { findChapter.mockReset(); findManga.mockReset(); });

  it("unknown id is a real 404, not a redirect to /manga (soft-404)", async () => {
    findChapter.mockResolvedValue(null);
    findManga.mockResolvedValue(null);
    for (const id of ["tidak-ada", "123e4567-e89b-12d3-a456-426614174000"]) {
      const err = await loader(args(id)).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(404);
    }
  });

  it("known slug still 301s to the canonical manga URL", async () => {
    findChapter.mockResolvedValue(null);
    findManga.mockResolvedValue({ slug: "lookism" });
    const err = await loader(args("lookism")).catch((e: unknown) => e);
    expect((err as Response).status).toBe(301);
    expect((err as Response).headers.get("location")).toBe("/manga/lookism");
  });
});
