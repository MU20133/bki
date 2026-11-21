export function stripReferenceCodes(value: string): string {
  return value
    .replace(/\[\s*r\s*[12]\s*(?:[·•|,/\-–—]?\s*p\.?\s*\d+)?\s*\]/gi, ' ')
    .replace(/\br\s*[12]\s*(?:[·•|,/\-–—]\s*)?p\.?\s*\d+/gi, ' ')
    .replace(/\br\s*[12]\b/gi, ' ')
    .replace(/\[\s*p\.?\s*\d+\s*\]/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}
