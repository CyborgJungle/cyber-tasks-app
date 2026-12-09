export const THEME_KEY = "ct-theme";
export const THEME_BG = { light: "#f3f3f4", dark: "#0c0c0e" } as const;

/** Inline, pre-paint: apply a stored light/dark override. "system" (default) follows the OS via CSS. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(e){e.setAttribute("content",t==="dark"?"${THEME_BG.dark}":"${THEME_BG.light}")})}}catch(e){}})();`;

/** Desktop sidebar: "auto" hides it to a slim rail that slides out on hover; "pinned" keeps it open. */
export type SidebarMode = "auto" | "pinned";
export const SIDEBAR_COOKIE = "ct-sidebar";
export const SIDEBAR_EVENT = "ct-sidebar-mode";
