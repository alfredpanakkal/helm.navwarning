export function parseJsonLdBlocks(html) {
  const blocks = Array.from(
    String(html || '').matchAll(/<script\\s+type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi),
    (match) => match[1]
  );

  return blocks.map((source, index) => {
    try {
      return JSON.parse(source);
    } catch (error) {
      throw new Error('JSON-LD block ' + (index + 1) + ' is invalid: ' + error.message);
    }
  });
}
