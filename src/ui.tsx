import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  ChevronDown,
  Search,
  Check,
  Crosshair,
  Plus,
  FileUp,
  FileDown,
  ClipboardList,
  GripVertical,
  ArrowDownUp,
  Ellipsis,
  ArrowRight,
  Globe2,
  Trash2,
  Copy,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  formatUnits,
  distanceUnits,
  type Film,
  type Point,
  type Stop,
  flying,
} from "./timeline";
import {
  country,
  lookup,
  type Place,
  reverse,
  split,
  valid,
  reorder,
  importTrip,
} from "./places";
import { vehicles } from "./vehicles";
import { change, useStore, switchTo } from "./store";
import {
  exportRoute,
  readProject,
  routeFormats,
  type RouteFormat,
} from "./routeFile";

export type DB = ReturnType<typeof lookup>;

export function Icon({
  title,
  children,
  onClick,
  disabled = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close();
      }}
    >
      <section className="modal">
        <div className="row">
          <h2>{title}</h2>
          <Icon disabled={busy} title="Close" onClick={close}>
            <X />
          </Icon>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Flag({ cc }: { cc: string }) {
  const [failed, set] = useState(false);
  return cc && !failed ? (
    <img
      className="flag"
      alt={cc}
      onError={() => set(true)}
      src={"./flags/" + cc.toLowerCase() + ".svg"}
    />
  ) : (
    <Globe2 />
  );
}
function Result({ p }: { p: Place }) {
  return (
    <>
      <Flag cc={p.cc} />
      <div className="grow text-left">
        <strong>
          {p.name} {p.code}
        </strong>
        <small>
          {p.description ?? country(p.cc)} · {p.lat.toFixed(3)},{" "}
          {p.lon.toFixed(3)}
        </small>
      </div>
    </>
  );
}
export const RoutePanel = memo(function RoutePanel({
  film,
  canExport,
  db,
  seek,
  pick,
  notice,
  locate,
}: {
  film: Film;
  canExport: boolean;
  db?: DB;
  seek: (t: number) => void;
  pick: () => void;
  notice: (s: string) => void;
  locate?: (p: Point) => string;
}) {
  const { legs } = film;
  const trip = useStore((s) => s.trip);
  const {
    stops,
    options: { miles },
  } = trip;
  const [format, setFormat] = useState<RouteFormat>("json");
  const [withSettings, includeSettings] = useState(true);
  const km = (n: number) => formatUnits(distanceUnits(n, miles), miles);
  const settings = useStore((s) => s.settings);
  const [panel, set] = useState(""),
    [idx, index] = useState(0),
    [q, query] = useState(""),
    [draft, edit] = useState<Stop>();
  const [choices, choose] = useState<Place[][]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const tokens = panel === "Paste route" ? split(q) : [];
  const results = panel === "Add destination" && q.trim() ? db?.find(q) : [];
  const enrich = (p: Stop) => (p.cc || !locate ? p : { ...p, cc: locate(p) });
  function open(action: string, i = stops.length) {
    set(action);
    index(i);
    edit(stops[i]);
    query("");
    choose([]);
    fail("");
  }
  function commit(next: Stop[]) {
    change({
      stops: next.map((p, i) =>
        (p.track || p.pathSource) &&
        stops.includes(p) &&
        stops[stops.indexOf(p) - 1] !== next[i - 1]
          ? { ...p, track: undefined, pathSource: undefined }
          : enrich(p),
      ),
    });
    set("");
  }
  function insert(list: Stop[]) {
    commit([...stops.slice(0, idx), ...list, ...stops.slice(idx)]);
  }
  function update(s: Stop) {
    const moved = s.lat !== stops[idx].lat || s.lon !== stops[idx].lon;
    change({
      stops: stops.map((p, i) =>
        i === idx
          ? moved
            ? enrich({ ...s, cc: "", code: undefined })
            : s
          : moved && i === idx + 1
            ? { ...p, track: undefined, pathSource: undefined }
            : p,
      ),
    });
    set("");
  }
  async function online() {
    wait(true);
    try {
      const url = settings.search
        .replace("{q}", encodeURIComponent(q))
        .replace("{key}", encodeURIComponent(settings.key));
      const rows = await (
        await fetch(url, {
          signal: AbortSignal.timeout(9000),
          referrerPolicy: "no-referrer",
        })
      ).json();
      const items = rows
        .map((r: { display_name: string; lat: string; lon: string }) => ({
          name: r.display_name.split(",")[0],
          lat: +r.lat,
          lon: +r.lon,
          cc: "",
          mode: "plane",
        }))
        .filter(valid);
      if (!items.length) throw Error();
      choose([items]);
    } catch {
      fail("Online search unavailable. Local matches are still available.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="routeHeading row">
        <h2>
          Destinations <span className="count">{stops.length}</span>
        </h2>
        <div className="flex">
          <Icon
            title="Reverse route"
            disabled={stops.length < 2}
            onClick={() => commit(reverse(stops))}
          >
            <ArrowDownUp />
          </Icon>
          <Icon
            title="Import travel file"
            onClick={() => upload.current?.click()}
          >
            <FileUp />
          </Icon>
          <Icon
            title="Export route"
            disabled={!canExport || !stops.length}
            onClick={() => open("Export route")}
          >
            <FileDown />
          </Icon>
        </div>
      </div>
      <input
        type="file"
        hidden
        ref={upload}
        accept=".gpx,.kml,.json,.geojson,.txt"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const text = await file.text();
            const imported = readProject(text);
            if (imported) {
              switchTo(imported);
              seek(0);
              notice("");
            } else if (file.name.toLowerCase().endsWith(".txt")) {
              open("Paste route");
              query(text);
            } else {
              const next = importTrip(text, file.name.split(".")[0]);
              commit([...stops, ...next]);
              seek(film.duration);
            }
          } catch (e) {
            open("Import failed");
            fail(e instanceof Error ? e.message : String(e));
          }
        }}
      />
      <div className="stops">
        {stops.map((p, i) => {
          const leg = legs[i - 1],
            spec = vehicles[p.mode],
            Vehicle = spec.icon;
          return (
            <div
              key={i}
              className="stop"
              draggable
              onDragStart={(e) =>
                e.dataTransfer.setData("text/plain", String(i))
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = Number(e.dataTransfer.getData("text/plain"));
                if (stops[from]) commit(reorder(stops, from, i));
              }}
            >
              {leg && (
                <div className="segment">
                  <button onClick={() => open("Transport", i)}>
                    <Vehicle size={15} />
                    {spec.name}
                    <ChevronDown size={13} />
                  </button>
                  <span>{km(leg.route.km)}</span>
                  {!leg.air && leg.b.track === undefined && (
                    <strong
                      className="routeWarning"
                      title="No road geometry available"
                    >
                      ⚠ Direct
                    </strong>
                  )}
                </div>
              )}
              <div className="stopRow">
                <GripVertical className="grip" size={16} />
                <span className="node" />
                <button
                  className="place"
                  title={p.lat + ", " + p.lon}
                  onClick={() => seek(leg ? leg.landing + 0.31 : 0)}
                >
                  <Flag key={p.cc} cc={p.cc} />
                  <div className="min-w-0">
                    <div className="city">
                      <b>{p.name}</b>
                      {p.code && <em>{p.code}</em>}
                    </div>
                    <small>
                      {country(p.cc)}
                      {p.date ? " · " + p.date : ""}
                    </small>
                  </div>
                </button>
                <Icon
                  title={"Edit " + p.name}
                  onClick={() => open("Edit destination", i)}
                >
                  <Ellipsis />
                </Icon>
              </div>
            </div>
          );
        })}
      </div>
      <button className="add" onClick={() => open("Add destination")}>
        <Plus size={18} />
        Add destination
      </button>
      <div className="extras">
        <button onClick={() => open("Paste route")}>
          <ClipboardList />
          Paste route
        </button>
        <button onClick={pick}>
          <Crosshair />
          Pick on map
        </button>
      </div>
      {panel && (
        <Modal title={panel} close={() => set("")} busy={busy}>
          {panel === "Export route" && (
            <>
              <p>
                {trip.name} · {stops.length} stops
              </p>
              <label className="field">
                Route format
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as RouteFormat)}
                >
                  {Object.entries(routeFormats).map(([ext, [label]]) => (
                    <option key={ext} value={ext}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {format === "txt" && (
                <label className="toggle row">
                  Include project settings
                  <input
                    type="checkbox"
                    checked={withSettings}
                    onChange={(e) => includeSettings(e.target.checked)}
                  />
                </label>
              )}
              <p>
                {format === "txt"
                  ? withSettings
                    ? "The first line is ready to paste. Keep the settings comment to restore the full project."
                    : "Only the bulk route will be saved. Import opens the route review."
                  : "Import this file to open a separate project with the same stops, tracks and settings."}
              </p>
              <button
                className="primary"
                onClick={() => {
                  try {
                    const file = exportRoute(
                      trip,
                      format,
                      film.stops,
                      withSettings,
                    );
                    const a = document.createElement("a");
                    a.download = file.name;
                    a.href = URL.createObjectURL(
                      new Blob([file.text], {
                        type: file.type + ";charset=utf-8",
                      }),
                    );
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
                    set("");
                  } catch (e) {
                    fail(String(e));
                  }
                }}
              >
                <FileDown size={17} /> Download route
              </button>
            </>
          )}
          {panel === "Add destination" && (
            <>
              <label className="search">
                <Search size={18} />
                <input
                  autoFocus
                  placeholder="City, airport, IATA or lat, lon"
                  value={q}
                  onChange={(e) => {
                    query(e.target.value);
                    choose([]);
                  }}
                />
              </label>
              {settings.search && q && (
                <button className="secondary" disabled={busy} onClick={online}>
                  Search online for “{q}”
                </button>
              )}
              <div className="results">
                {(choices[0] ?? results)?.map((p, i) => (
                  <button key={i} onClick={() => insert([p])}>
                    <Result p={p} />
                    <Plus size={16} />
                  </button>
                ))}
              </div>
              {!results?.length && (
                <p>
                  {db
                    ? q
                      ? "No local match. Try a nearby city or coordinates."
                      : "Search the offline city and airport directory."
                    : "Loading offline directory…"}
                </p>
              )}
            </>
          )}
          {panel === "Paste route" && (
            <>
              <textarea
                autoFocus
                value={q}
                onChange={(e) => {
                  query(e.target.value);
                  choose([]);
                }}
                placeholder="MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC"
              />
              <p>
                Separate stops with &gt; or a new line. Review the matches
                before adding them.
              </p>
              {choices.map((list, i) => (
                <label key={i} className="field">
                  {tokens[i]}
                  {list.length ? (
                    <select
                      value={0}
                      onChange={(e) => {
                        const c = choices.slice(),
                          j = +e.target.value;
                        c[i] = [list[j], ...list.filter((_, k) => k !== j)];
                        choose(c);
                      }}
                    >
                      {list.map((p, k) => (
                        <option key={k} value={k}>
                          {p.name} {p.code} · {country(p.cc)} (
                          {p.lat.toFixed(2)}, {p.lon.toFixed(2)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong>No match</strong>
                  )}
                </label>
              ))}
              {choices.length ? (
                <button
                  className="primary"
                  disabled={choices.some((a) => !a.length)}
                  onClick={() => insert(choices.map((c) => c[0]))}
                >
                  Add {choices.length} stops
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!db || !tokens.length}
                  onClick={() => choose(tokens.map((v) => db!.find(v)))}
                >
                  Review route
                  <ArrowRight />
                </button>
              )}
            </>
          )}
          {panel === "Transport" && draft && (
            <>
              <div className="modes">
                {Object.entries(vehicles).map(([id, v]) => (
                  <button
                    key={id}
                    className={draft.mode === id ? "active" : ""}
                    onClick={() =>
                      update({
                        ...draft,
                        mode: id,
                        ...(draft.pathSource && draft.mode !== id
                          ? { pathSource: undefined, track: undefined }
                          : {}),
                      })
                    }
                  >
                    <v.icon />
                    {v.name}
                  </button>
                ))}
              </div>
              {!flying(draft.mode) && (
                <>
                  <p>
                    {draft.track !== undefined
                      ? "Following saved track."
                      : legs[idx - 1]?.b.track !== undefined
                        ? "Following cached road route."
                        : "No detailed route. Following a direct terrain path."}
                  </p>
                </>
              )}
            </>
          )}
          {panel === "Edit destination" && draft && (
            <>
              <div className="flex items-center gap-3">
                <Flag cc={draft.cc} />
                <div>
                  {country(draft.cc)} {draft.code}
                  <small>
                    {idx
                      ? vehicles[draft.mode].name +
                        " · " +
                        km(legs[idx - 1].route.km)
                      : "Starting point"}
                  </small>
                </div>
              </div>
              <label className="field">
                Name
                <input
                  value={draft.name}
                  onChange={(e) => edit({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                {(["lat", "lon"] as const).map((k) => (
                  <label key={k} className="field">
                    {k === "lat" ? "Latitude" : "Longitude"}
                    <input
                      type="number"
                      step="any"
                      value={Number.isFinite(draft[k]) ? draft[k] : ""}
                      onChange={(e) =>
                        edit({
                          ...draft,
                          [k]: e.target.valueAsNumber,
                          track: undefined,
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <label className="field">
                Travel date
                <input
                  type="date"
                  value={draft.date ?? ""}
                  onChange={(e) => edit({ ...draft, date: e.target.value })}
                />
              </label>
              <div className="actions">
                <Icon
                  title="Move up"
                  disabled={!idx}
                  onClick={() => commit(reorder(stops, idx, idx - 1))}
                >
                  <ArrowUp />
                </Icon>
                <Icon
                  title="Move down"
                  disabled={idx === stops.length - 1}
                  onClick={() => commit(reorder(stops, idx, idx + 1))}
                >
                  <ArrowDown />
                </Icon>
                <Icon
                  title="Duplicate"
                  onClick={() => insert([{ ...draft, track: undefined }])}
                >
                  <Copy />
                </Icon>
                <Icon
                  title="Insert after"
                  onClick={() => open("Add destination", idx + 1)}
                >
                  <CornerDownLeft />
                </Icon>
                <Icon
                  title="Delete stop"
                  onClick={() => commit(stops.filter((_, j) => j !== idx))}
                >
                  <Trash2 />
                </Icon>
                <button
                  className="primary ml-auto"
                  disabled={!valid(draft) || !draft.name.trim()}
                  onClick={() => update(draft)}
                >
                  <Check size={16} />
                  Save
                </button>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
});
