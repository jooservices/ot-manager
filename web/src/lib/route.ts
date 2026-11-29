import { useEffect, useState } from "react";

// The screens are addressed by the part after "#", for example "#tinh-ot-chi-tiet?kq=nomatch".

export const VIEWS = ["duyet-ot", "cham-cong", "tinh-ot", "tinh-ot-chi-tiet", "tinh-ot-phong", "tinh-ot-nhieu-thang", "nhan-su", "phong-ban", "ngay-le", "quy-tac-ot", "du-lieu", "nhat-ky"] as const;
export type ViewId = (typeof VIEWS)[number];
export const MONTH_VIEWS: readonly ViewId[] = ["tinh-ot", "tinh-ot-chi-tiet", "tinh-ot-phong"];

export interface Location {
  view: ViewId;
  params: Record<string, string>;
}

/** Reads "#view?key=value&..." into a view and its parameters; an unknown view falls back to the first. */
export function parseHash(hash: string): Location {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  const view = (VIEWS as readonly string[]).includes(path) ? (path as ViewId) : VIEWS[0];
  return { view, params: Object.fromEntries(new URLSearchParams(query)) };
}

export const hashOf = (view: ViewId, params: Record<string, string> = {}): string => {
  const query = new URLSearchParams(params).toString();
  return `#${view}${query ? `?${query}` : ""}`;
};

/** The current location, following the address bar. */
export function useLocation(): Location {
  const [location, setLocation] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setLocation(parseHash(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return location;
}

export function go(view: ViewId, params: Record<string, string> = {}): void {
  window.location.hash = hashOf(view, params);
}
