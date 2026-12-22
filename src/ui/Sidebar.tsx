import { Route, Globe2, Palette, SlidersHorizontal } from "lucide-react";
import { formatUnits, type Film } from "@/story/timeline";
import { useStore } from "@/state/store";
import type { DB } from "@/search/directory";
import type { Studio } from "@/render/studio";
import { RoutePanel } from "./ui";
import { Look } from "./options";
export function Sidebar({
  tab,
  select,
  loading,
  studio,
  film,
  db,
  seek,
  notice,
  pick,
}: {
  tab: number;
  select: (tab: number) => void;
  loading: string;
  studio?: Studio;
  film: Film;
  db?: DB;
  seek: (time: number) => void;
  notice: (msg: string) => void;
  pick: () => void;
}) {
  const miles = useStore((s) => s.trip.options.miles);
  return (
    <aside>
      <nav>
        {[Route, Palette, SlidersHorizontal].map((I, i) => (
          <button
            key={i}
            onClick={() => select(i)}
            className={tab === i ? "active" : ""}
          >
            <I size={17} />
            {["Route", "Style", "Motion"][i]}
          </button>
        ))}
      </nav>
      <div className="scroll" key={tab}>
        {tab === 0 ? (
          <RoutePanel
            canExport={!loading && !!studio}
            locate={studio?.locate}
            film={film}
            db={db}
            seek={seek}
            notice={notice}
            pick={pick}
          />
        ) : (
          <Look studio={studio} motion={tab === 2} />
        )}
      </div>
      <footer>
        <div>
          <Route /> <strong>{formatUnits(film.total(miles), miles)}</strong>
        </div>
        <i />
        <div>
          <Globe2 />
          <strong>{film.countries.length} countries</strong>
        </div>
      </footer>
    </aside>
  );
}
