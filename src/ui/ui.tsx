import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  ChevronDown,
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
} from "@/story/timeline";
import {
  country,
  stopOf,
  type Place,
  reverse,
  split,
  valid,
  reorder,
  importTrip,
} from "@/search/places";
import { vehicles } from "@/render/vehicles";
import { change, useStore, switchTo } from "@/state/store";
import {
  exportRoute,
  readProject,
  routeFormats,
  type RouteFormat,
} from "@/state/routeFile";

import type { DB } from "@/search/directory";
import { DestinationSearch, optionName, Flag } from "./DestinationSearch";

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
  const stops = useStore((s) => s.trip.stops);
  const [format, setFormat] = useState<RouteFormat>("json");
  const [withSettings, includeSettings] = useState(true);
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
  function review() {
    wait(true);
    db!.search(tokens, stops[idx - 1], true, (lists) => {
      choose(lists);
      wait(false);
    });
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
      <DestinationList film={film} open={open} seek={seek} commit={commit} />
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
            <ExportRoute
              film={film}
              format={format}
              setFormat={setFormat}
              withSettings={withSettings}
              includeSettings={includeSettings}
              close={() => set("")}
              fail={fail}
            />
          )}
          {panel === "Add destination" && (
            <DestinationSearch
              db={db}
              previous={stops[idx - 1]}
              settings={settings}
              add={(p) => insert([p])}
              pick={() => {
                set("");
                pick();
              }}
            />
          )}
          {panel === "Paste route" && (
            <PasteRoute
              q={q}
              query={query}
              busy={busy}
              db={db}
              choices={choices}
              choose={choose}
              tokens={tokens}
              insert={insert}
              review={review}
            />
          )}
          {panel === "Transport" && draft && (
            <Transport draft={draft} update={update} leg={film.legs[idx - 1]} />
          )}
          {panel === "Edit destination" && draft && (
            <EditDestination
              draft={draft}
              edit={edit}
              update={update}
              idx={idx}
              film={film}
              open={open}
              insert={insert}
              commit={commit}
            />
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  );
});
type RouteActions = {
  film: Film;
  open: (action: string, i?: number) => void;
  commit: (list: Stop[]) => void;
};
function DestinationList({
  film,
  open,
  commit,
  seek,
}: RouteActions & { seek: (time: number) => void }) {
  const stops = useStore((s) => s.trip.stops);
  const miles = useStore((s) => s.trip.options.miles);
  const { legs } = film;
  const km = (n: number) => formatUnits(distanceUnits(n, miles), miles);
  return (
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
            onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i))}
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
  );
}
function ExportRoute({
  film,
  format,
  setFormat,
  withSettings,
  includeSettings,
  close,
  fail,
}: {
  film: Film;
  format: RouteFormat;
  setFormat: (value: RouteFormat) => void;
  withSettings: boolean;
  includeSettings: (enabled: boolean) => void;
  close: () => void;
  fail: (error: string) => void;
}) {
  const trip = useStore((s) => s.trip);
  const { stops } = trip;
  return (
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
            const file = exportRoute(trip, format, film.stops, withSettings);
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
            close();
          } catch (e) {
            fail(String(e));
          }
        }}
      >
        <FileDown size={17} /> Download route
      </button>
    </>
  );
}
function PasteRoute({
  busy,
  q,
  query,
  choices,
  choose,
  tokens,
  insert,
  db,
  review,
}: {
  busy: boolean;
  q: string;
  query: (text: string) => void;
  choices: Place[][];
  choose: (choices: Place[][]) => void;
  tokens: string[];
  insert: (stops: Stop[]) => void;
  db?: DB;
  review: () => void;
}) {
  return (
    <>
      <textarea
        readOnly={busy}
        autoFocus
        value={q}
        onChange={(e) => {
          query(e.target.value);
          choose([]);
        }}
        placeholder="MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC"
      />
      <p>
        Separate stops with &gt; or a new line. Review the matches before adding
        them.
      </p>
      {choices.map((list, i) => (
        <label key={i} className="field">
          {tokens[i]}
          {list.length > 1 && (
            <small>Confirm the destination or choose a different match</small>
          )}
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
                  {optionName(p)} ({p.lat.toFixed(2)}, {p.lon.toFixed(2)})
                </option>
              ))}
            </select>
          ) : (
            <strong>No match. Check the spelling or use coordinates.</strong>
          )}
        </label>
      ))}
      {choices.length ? (
        <button
          className="primary"
          disabled={choices.some((a) => !a.length)}
          onClick={() => insert(choices.map((c) => stopOf(c[0])))}
        >
          Add {choices.length} stops
        </button>
      ) : (
        <button
          className="primary"
          disabled={!db || busy || !tokens.length}
          onClick={review}
        >
          Review route
          <ArrowRight />
        </button>
      )}
    </>
  );
}
type StopEditor = { draft: Stop; update: (stop: Stop) => void };
function Transport({
  draft,
  update,
  leg,
}: StopEditor & { leg?: Film["legs"][number] }) {
  return (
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
              : leg?.b.track !== undefined
                ? "Following cached road route."
                : "No detailed route. Following a direct terrain path."}
          </p>
        </>
      )}
    </>
  );
}
function EditDestination({
  draft,
  edit,
  update,
  idx,
  film,
  open,
  commit,
  insert,
}: StopEditor &
  RouteActions & {
    idx: number;
    edit: (draft: Stop) => void;
    insert: (list: Stop[]) => void;
  }) {
  const stops = useStore((s) => s.trip.stops);
  const miles = useStore((s) => s.trip.options.miles);
  const { legs } = film;
  const km = (n: number) => formatUnits(distanceUnits(n, miles), miles);
  return (
    <>
      <div className="flex items-center gap-3">
        <Flag cc={draft.cc} />
        <div>
          {country(draft.cc)} {draft.code}
          <small>
            {idx
              ? vehicles[draft.mode].name + " · " + km(legs[idx - 1].route.km)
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
  );
}
