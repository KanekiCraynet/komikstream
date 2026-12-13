/** Streaming byte cap for the image proxy. The content-length header is
 *  only a hint: chunked upstream responses omit it, so bytes are counted
 *  as they flow and the stream errors (aborting the upstream read) as
 *  soon as the cap is exceeded. */
export const MAX_IMAGE_BYTES = 15_000_000;

export function cappedStream(
  body: ReadableStream<Uint8Array>,
  maxBytes: number = MAX_IMAGE_BYTES,
  onDone?: () => void,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let seen = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          onDone?.();
          controller.close();
          return;
        }
        seen += value.byteLength;
        if (seen > maxBytes) {
          await reader.cancel("image too large").catch(() => {});
          onDone?.();
          controller.error(new Error("image exceeds byte cap"));
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        onDone?.();
        controller.error(err);
      }
    },
    async cancel(reason) {
      onDone?.();
      await reader.cancel(reason).catch(() => {});
    },
  });
}
