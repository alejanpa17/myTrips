import { useEffect } from "react";
import { undo, redo, setPlayback } from "@/state/store";
export function useKeyboardShortcuts(
  panel: string,
  busy: boolean,
  toggle: () => void,
  expand: (expanded: boolean) => void,
) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        panel ||
        busy ||
        document.querySelector("dialog[open]") ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.key === "Escape") {
        expand(false);
        setPlayback({ orbit: undefined });
      }
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
}
