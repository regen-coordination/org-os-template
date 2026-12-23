/** A PNG made in a test: its signature, a 1×1 header, one data chunk holding `data`, and its end (CRCs left as zeros, which
 *  nothing here reads). The metadata remover (S3, 0.4.8) keeps it byte for byte, so a picture's hash is its own. */
export function tinyPng(...data: number[]): Uint8Array<ArrayBuffer> {
  const be32 = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  const chunk = (type: string, body: number[]) => [...be32(body.length), ...[...type].map(c => c.charCodeAt(0)), ...body, 0, 0, 0, 0]
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', [...be32(1), ...be32(1), 8, 2, 0, 0, 0]), ...chunk('IDAT', data), ...chunk('IEND', [])])
}
