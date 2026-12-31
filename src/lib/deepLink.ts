const DESIGN_PARAM = 'design';

/** Read the design id requested via a shareable `?design=<id>` link. */
export function getDesignIdFromUrl(url: string = window.location.href): string | null {
  try {
    const parsed = new URL(url);
    const value = parsed.searchParams.get(DESIGN_PARAM)?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

/** Build a shareable URL that opens the given design in the gallery. */
export function buildDesignShareUrl(
  designId: string,
  baseUrl: string = window.location.href,
): string {
  const url = new URL(baseUrl);
  url.searchParams.set(DESIGN_PARAM, designId);
  url.hash = '';
  return url.toString();
}

/** Remove the design parameter after it has been consumed. */
export function stripDesignParamFromUrl(url: string = window.location.href): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete(DESIGN_PARAM);
    return parsed.toString();
  } catch {
    return url;
  }
}
