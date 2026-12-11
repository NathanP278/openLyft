function concatBytes(chunks: Uint8Array[], totalLength: number): Uint8Array<ArrayBuffer> {
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function decompressBytesToText(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const decoder = new TextDecoder('utf-8');
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) return decoder.decode(bytes);

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported in this environment');
  }

  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

  const reader = input.pipeThrough(new DecompressionStream('gzip')).getReader();
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      text += decoder.decode(value, { stream: true });
    }
  }
  text += decoder.decode();
  return text;
}

export async function readResponseAsJsonOrGzip<T>(
  response: Response,
  options?: {
    onProgress?: (pct: number) => void;
    totalBytesHint?: number;
    maxProgressPct?: number;
  }
): Promise<T> {
  const maxPct = options?.maxProgressPct ?? 75;
  const headerLen = Number(response.headers?.get('content-length') ?? 0);
  const expectedBytes = headerLen > 0 ? headerLen : (options?.totalBytesHint ?? 0);

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (options?.onProgress && expectedBytes > 0) {
          options.onProgress(Math.min(maxPct, Math.round((received / expectedBytes) * maxPct)));
        }
      }
    }
    return JSON.parse(await decompressBytesToText(concatBytes(chunks, received))) as T;
  }

  options?.onProgress?.(maxPct);
  if (typeof response.arrayBuffer === 'function') {
    const bytes = new Uint8Array(await response.arrayBuffer());
    return JSON.parse(await decompressBytesToText(bytes)) as T;
  }
  if (typeof response.json === 'function') return (await response.json()) as T;
  return JSON.parse(await response.text()) as T;
}
