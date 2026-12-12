import { describe, expect, it, vi } from "vitest";
import { shareOrCopy } from "./share";

const data = { title: "Lookism", text: "Baca Lookism di KuroManga", url: "https://kuromanga.id/manga/lookism" };

describe("shareOrCopy", () => {
  it("uses native share when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    await expect(shareOrCopy(data, { share, clipboard: { writeText } })).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith(data);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("cancelled sheet does not copy", async () => {
    const abort = new Error("cancelled");
    abort.name = "AbortError";
    const writeText = vi.fn();
    await expect(
      shareOrCopy(data, { share: vi.fn().mockRejectedValue(abort), clipboard: { writeText } }),
    ).resolves.toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("share failure falls back to clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(
      shareOrCopy(data, { share: vi.fn().mockRejectedValue(new Error("nope")), clipboard: { writeText } }),
    ).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledWith(data.url);
  });

  it("canShare false skips share, copies url", async () => {
    const share = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    await expect(
      shareOrCopy(data, { share, canShare: () => false, clipboard: { writeText } }),
    ).resolves.toBe("copied");
    expect(share).not.toHaveBeenCalled();
  });

  it("no share and no clipboard fails", async () => {
    await expect(shareOrCopy(data, {})).resolves.toBe("failed");
  });

  it("clipboard rejection fails", async () => {
    await expect(
      shareOrCopy(data, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } }),
    ).resolves.toBe("failed");
  });
});
