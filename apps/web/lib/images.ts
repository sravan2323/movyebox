const BASE = "https://image.tmdb.org/t/p";
export const poster = (path: string | null, size: "w185" | "w342" | "w500" = "w342") => (path ? `${BASE}/${size}${path}` : null);
export const backdrop = (path: string | null) => (path ? `${BASE}/w1280${path}` : null);
export const profile = (path: string | null) => (path ? `${BASE}/w185${path}` : null);
