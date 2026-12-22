import { useEffect, useState } from "react";
import { useStore, restore } from "@/state/store";
import { type DB, openDirectory } from "@/search/directory";
export function useDirectory(notice: (text: string) => void) {
  const [db, directory] = useState<DB>();
  useEffect(() => {
    void restore();
    let close: (() => void) | undefined;
    let cancelled = false;
    void offline.then((cacheName) => {
      if (!cancelled)
        close = openDirectory(
          directory,
          () =>
            notice("Local directory unavailable. Reload to restore search."),
          cacheName,
        );
    });
    return () => {
      cancelled = true;
      close?.();
    };
  }, [notice]);
  return db;
}
// On first visit the page is not yet controlled by the service worker.
// Request access to the directory while other app assets are installing.
async function installOffline() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    if (navigator.serviceWorker.controller) return;
    const installer =
      registration?.installing ?? registration?.waiting ?? registration?.active;
    if (!installer) return;
    return await new Promise<string | undefined>((resolve) => {
      const channel = new MessageChannel();
      const finish = (key?: string) => {
        installer.removeEventListener("statechange", changed);
        channel.port1.close();
        resolve(key);
      };
      const changed = () => {
        if (installer.state === "activated" || installer.state === "redundant")
          finish();
      };
      channel.port1.onmessage = (event) => finish(event.data);
      installer.addEventListener("statechange", changed);
      if (installer.state === "installing")
        installer.postMessage("directory", [channel.port2]);
      changed();
    });
  } catch {
    useStore.setState({
      warning: "Offline installation unavailable. Keep this tab open.",
    });
  }
}
const offline = installOffline();
