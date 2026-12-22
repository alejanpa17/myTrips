import type { Point } from "@/story/timeline";
import type { Place } from "./places";
type Label = Point & { name: string; cc: string };
type Callback = (lists: Place[][], partial: boolean) => void;
export type DB = {
  cities: Label[];
  search: (
    values: string[],
    previous: Point | undefined,
    bulk: boolean,
    receive: Callback,
  ) => () => void;
};
export function openDirectory(
  ready: (db: DB) => void,
  failed: () => void,
  cacheName?: string,
) {
  const worker = new Worker(new URL("./places.worker.ts", import.meta.url), {
    type: "module",
  });
  let next = 0;
  const callbacks = new Map<number, Callback>();
  const search: DB["search"] = (values, previous, bulk, receive) => {
    const id = ++next;
    callbacks.set(id, (lists, partial) =>
      receive(lists.length ? lists : values.map(() => []), partial),
    );
    worker.postMessage({
      id,
      values,
      bulk,
      previous: previous && { lat: previous.lat, lon: previous.lon },
    });
    return () => callbacks.delete(id);
  };
  worker.onmessage = ({ data }) => {
    const { cities, id, lists, partial, error } = data;
    if (cities) ready({ cities, search });
    else if (error) {
      failed();
      callbacks.get(id)?.([], false);
    } else callbacks.get(id)?.(lists, !!partial);
    if (!partial) callbacks.delete(id);
  };
  worker.onerror = failed;
  worker.postMessage({ cacheName, base: new URL("./", document.baseURI).href });
  return () => worker.terminate();
}
