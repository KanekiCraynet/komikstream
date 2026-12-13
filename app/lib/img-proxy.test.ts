import { describe, expect, it } from "vitest";
import { cappedStream } from "./img-proxy";

function streamOf(chunks: number[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const n of chunks) controller.enqueue(new Uint8Array(n));
      controller.close();
    },
  });
}

async function readAll(s: ReadableStream<Uint8Array>): Promise<number> {
  const reader = s.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return total;
    total += value.byteLength;
  }
}

describe("cappedStream", () => {
  it("passes through bodies under the cap", async () => {
    await expect(readAll(cappedStream(streamOf([10, 20, 30]), 100))).resolves.toBe(60);
  });

  it("errors once cumulative bytes exceed the cap (chunked, no content-length)", async () => {
    await expect(readAll(cappedStream(streamOf([60, 60, 60]), 100))).rejects.toThrow(
      "image exceeds byte cap",
    );
  });

  it("allows exactly the cap", async () => {
    await expect(readAll(cappedStream(streamOf([50, 50]), 100))).resolves.toBe(100);
  });
});
