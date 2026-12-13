// The map editor for a teacher's world: picture, 12 locations, the gathering place (the podium sits at its top),
// blocked areas, names and icons, private or public. Drag things on the map; draw blocked areas with the tools.
import { useEffect, useRef, useState } from "react";
import { call } from "./teacherApi";
import { DEFAULT_TYPE_NAMES, ICON_KEYS, RESOURCE_TYPES, typeIcon, typeName, type MapData, type Obstacle, type ResourceType } from "../../../shared/mapTypes";

interface WorldRecord {
  id: string;
  visibility: "private" | "public";
  map: MapData;
  ready: boolean;
  problems: string[];
  hasBackground: boolean;
}

type Sel = { kind: "loc"; i: number } | { kind: "obs"; i: number } | { kind: "gathering" } | null;
type Tool = "move" | "rect" | "circle";
type Drag =
  | { kind: "move"; sel: Exclude<Sel, null>; dx: number; dy: number }
  | { kind: "draw"; tool: "rect" | "circle"; x0: number; y0: number; x: number; y: number }
  | null;

const RULES: Record<ResourceType, string> = {
  food: "living points + 1 supply",
  water: "living points + 1 supply",
  shelter: "living points; the first question gives shelter",
  treasure: "treasure points (locked at 0 living)",
};

export default function WorldEditor({ id, onClose, onQuestions }: { id: string; onClose(): void; onQuestions(): void }) {
  const [world, setWorld] = useState<WorldRecord | null>(null);
  const [map, setMap] = useState<MapData | null>(null);
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [sel, setSel] = useState<Sel>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [drag, setDrag] = useState<Drag>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    call<{ world: WorldRecord }>(`/api/teacher/worlds/${id}`)
      .then(({ world: w }) => {
        setWorld(w);
        setMap(w.map);
        setVisibility(w.visibility);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  // Delete removes the selected blocked area
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && sel?.kind === "obs" && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        removeObstacle(sel.i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (error && !map) return <main className="tp-main"><p className="start-error">{error}</p></main>;
  if (!map || !world) return <main className="tp-main tp-sub">Loading…</main>;

  const change = (m: MapData) => {
    setMap(m);
    setDirty(true);
    setSaved(null);
  };
  const removeObstacle = (i: number) => {
    change({ ...map, obstacles: map.obstacles.filter((_, k) => k !== i) });
    setSel(null);
  };

  /** Page pointer → map coordinates */
  const toMap = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.round(Math.min(map.width, Math.max(0, p.x))), y: Math.round(Math.min(map.height, Math.max(0, p.y))) };
  };
  const posOf = (s: Exclude<Sel, null>) => (s.kind === "loc" ? map.locations[s.i] : s.kind === "obs" ? map.obstacles[s.i] : map.playground);

  const startMove = (s: Exclude<Sel, null>) => (e: React.PointerEvent) => {
    if (tool !== "move") return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toMap(e);
    const at = posOf(s);
    setSel(s);
    setDrag({ kind: "move", sel: s, dx: at.x - p.x, dy: at.y - p.y });
  };
  const onDown = (e: React.PointerEvent) => {
    const p = toMap(e);
    if (tool === "move") {
      setSel(null);
      return;
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: "draw", tool, x0: p.x, y0: p.y, x: p.x, y: p.y });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toMap(e);
    if (drag.kind === "draw") return setDrag({ ...drag, x: p.x, y: p.y });
    const x = p.x + drag.dx;
    const y = p.y + drag.dy;
    const s = drag.sel;
    if (s.kind === "loc") change({ ...map, locations: map.locations.map((l, i) => (i === s.i ? { ...l, x, y } : l)) });
    else if (s.kind === "obs") change({ ...map, obstacles: map.obstacles.map((o, i) => (i === s.i ? { ...o, x, y } : o)) });
    else change({ ...map, playground: { ...map.playground, x, y }, podium: podiumFor({ x, y }) });
  };
  const onUp = () => {
    if (drag?.kind === "draw") {
      const o = drawn(drag);
      if (o) {
        change({ ...map, obstacles: [...map.obstacles, o] });
        setSel({ kind: "obs", i: map.obstacles.length });
      }
    }
    setDrag(null);
  };

  const save = async () => {
    setBusy("Saving…");
    setError(null);
    try {
      const r = await call<{ world: WorldRecord }>(`/api/teacher/worlds/${id}`, "PUT", { map, visibility });
      setWorld(r.world);
      setMap(r.world.map);
      setDirty(false);
      setSaved(r.world.ready ? "Saved. The world is ready to play." : "Saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file: File) => {
    setBusy("Shrinking and uploading the picture…");
    setError(null);
    try {
      const { data, type } = await shrinkPicture(file, map.width, map.height);
      const r = await call<{ world: WorldRecord }>(`/api/teacher/worlds/${id}/background`, "PUT", { data, type });
      setWorld(r.world);
      setMap({ ...map, background: r.world.map.background });
      setSaved("Picture uploaded.");
    } catch (e) {
      setError((e as Error).message || "That picture couldn't be used. Try a JPEG or PNG.");
    } finally {
      setBusy(null);
    }
  };

  const loc = sel?.kind === "loc" ? map.locations[sel.i] : null;
  const obs = sel?.kind === "obs" ? map.obstacles[sel.i] : null;
  const counts = RESOURCE_TYPES.map((t) => [t, map.locations.filter((l) => l.type === t).length] as const);
  const preview = drag?.kind === "draw" ? drawn(drag) : null;

  return (
    <main className="tp-main we-main">
      <div className="tp-title-row">
        <div>
          <button className="tp-link" onClick={onClose}>
            ‹ All worlds
          </button>
          <h1>{map.name}</h1>
        </div>
        <div className="tp-actions">
          {dirty && <span className="we-unsaved">Unsaved changes</span>}
          <button className="secondary" onClick={onQuestions}>
            Questions
          </button>
          <button className="primary" disabled={!!busy} onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>

      <div className="we-layout">
        <div className="we-canvas-wrap">
          <div className="we-tools">
            {(
              [
                ["move", "✋ Move"],
                ["rect", "▭ Draw a blocked rectangle"],
                ["circle", "◯ Draw a blocked circle"],
              ] as const
            ).map(([t, label]) => (
              <button key={t} className={`we-tool ${tool === t ? "we-tool-on" : ""}`} onClick={() => setTool(t)}>
                {label}
              </button>
            ))}
            <span className="we-tip">
              {tool === "move" ? "Drag locations, the gathering place or blocked areas." : "Drag on the map to draw. Players can't walk there."}
            </span>
          </div>
          <svg
            ref={svgRef}
            className={`we-canvas we-tool-${tool}`}
            viewBox={`0 0 ${map.width} ${map.height}`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerLeave={onUp}
          >
            {map.background ? (
              <image href={map.background} x={0} y={0} width={map.width} height={map.height} preserveAspectRatio="none" />
            ) : (
              <>
                <rect width={map.width} height={map.height} fill="#1e1f26" />
                <text x={map.width / 2} y={140} textAnchor="middle" fill="#9aa0a6" fontSize={56}>
                  Upload a picture for this world (right)
                </text>
              </>
            )}
            {map.obstacles.map((o, i) => (
              <Shape key={i} o={o} selected={sel?.kind === "obs" && sel.i === i} onDown={startMove({ kind: "obs", i })} />
            ))}
            {preview && <Shape o={preview} selected />}
            <g onPointerDown={startMove({ kind: "gathering" })} className="we-drag">
              <circle cx={map.playground.x} cy={map.playground.y} r={map.playground.r} fill="rgba(255,255,255,0.18)" stroke={sel?.kind === "gathering" ? "#2f6fd8" : "#f2c94c"} strokeWidth={10} />
              {(["second", "first", "third"] as const).map((k) => (
                <rect key={k} x={map.podium[k].x - 30} y={map.podium[k].y + 20} width={60} height={map.playground.y + 30 - map.podium[k].y - 20} fill={k === "first" ? "#f2c94c" : k === "second" ? "#c0c6cf" : "#c8834d"} />
              ))}
              <text x={map.playground.x} y={map.playground.y + map.playground.r * 0.55} textAnchor="middle" fontSize={40} fontWeight={700} fill="#fff" stroke="#1d1d1f" strokeWidth={8} paintOrder="stroke">
                {map.playground.name}
              </text>
            </g>
            {map.locations.map((l, i) => {
              const on = sel?.kind === "loc" && sel.i === i;
              return (
                <g key={l.id} onPointerDown={startMove({ kind: "loc", i })} className="we-drag">
                  <circle cx={l.x} cy={l.y} r={90} fill={on ? "rgba(47,111,216,0.18)" : "rgba(255,255,255,0.06)"} stroke={on ? "#2f6fd8" : "rgba(255,255,255,0.35)"} strokeWidth={4} strokeDasharray="12 10" />
                  <image href={`/icons/${typeIcon(map, l.type)}.svg`} x={l.x - 48} y={l.y - 48} width={96} height={96} />
                  <text x={l.x} y={l.y + 86} textAnchor="middle" fontSize={34} fontWeight={700} fill="#fff" stroke="#1d1d1f" strokeWidth={8} paintOrder="stroke">
                    {l.label || "(no label)"}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="we-tip">
            The picture fills a 4:3 map (it's shrunk and cropped to fit). The dashed circle around a location is how close players must be
            to open it.
          </p>
        </div>

        <aside className="we-panel">
          {busy && <p className="tp-notice">{busy}</p>}
          {error && <p className="start-error">{error}</p>}
          {saved && !dirty && <p className="tp-notice">{saved}</p>}

          <section>
            <h3>World</h3>
            <label className="we-field">
              <span>Name</span>
              <input className="start-input" maxLength={40} value={map.name} onChange={(e) => change({ ...map, name: e.target.value })} />
            </label>
            <label className="we-field">
              <span>
                Short description <small>(optional, shown on the start screen)</small>
              </span>
              <input
                className="start-input"
                maxLength={120}
                value={map.description ?? ""}
                placeholder="e.g. An island where every bridge is a fraction."
                onChange={(e) => change({ ...map, description: e.target.value })}
              />
            </label>
            <div className="we-vis">
              {(["private", "public"] as const).map((v) => (
                <button key={v} className={`theme-card ${visibility === v ? "theme-card-on" : ""}`} onClick={() => (setVisibility(v), setDirty(true))}>
                  {v === "private" ? "Private" : "Public"}
                  <small>{v === "private" ? "Only your class codes" : "Other teachers can add it"}</small>
                </button>
              ))}
            </div>
            <button className="secondary we-upload" disabled={!!busy} onClick={() => fileRef.current?.click()}>
              {world.hasBackground ? "Replace the picture" : "Upload a picture"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </section>

          {loc && sel?.kind === "loc" && (
            <section className="we-selected">
              <h3>Selected location</h3>
              <label className="we-field">
                <span>Label</span>
                <input
                  className="start-input"
                  maxLength={24}
                  value={loc.label}
                  onChange={(e) => change({ ...map, locations: map.locations.map((l, i) => (i === sel.i ? { ...l, label: e.target.value } : l)) })}
                />
              </label>
              <label className="we-field">
                <span>Type</span>
                <select
                  className="tp-select"
                  value={loc.type}
                  onChange={(e) => change({ ...map, locations: map.locations.map((l, i) => (i === sel.i ? { ...l, type: e.target.value as ResourceType } : l)) })}
                >
                  {RESOURCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {typeName(map, t)}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}
          {obs && sel?.kind === "obs" && (
            <section className="we-selected">
              <h3>Selected blocked area</h3>
              {obs.w !== undefined ? (
                <div className="we-two">
                  <NumField label="Width" value={obs.w} onChange={(w) => change({ ...map, obstacles: map.obstacles.map((o, i) => (i === sel.i ? { ...o, w } : o)) })} />
                  <NumField label="Height" value={obs.h ?? 0} onChange={(h) => change({ ...map, obstacles: map.obstacles.map((o, i) => (i === sel.i ? { ...o, h } : o)) })} />
                </div>
              ) : (
                <NumField label="Radius" value={obs.r ?? 0} onChange={(r) => change({ ...map, obstacles: map.obstacles.map((o, i) => (i === sel.i ? { ...o, r } : o)) })} />
              )}
              <button className="tp-link tp-delete" onClick={() => removeObstacle(sel.i)}>
                Delete this blocked area (or press Delete)
              </button>
            </section>
          )}

          <section>
            <h3>Gathering place</h3>
            <label className="we-field">
              <span>Name</span>
              <input
                className="start-input"
                maxLength={30}
                value={map.playground.name}
                onChange={(e) => change({ ...map, playground: { ...map.playground, name: e.target.value } })}
              />
            </label>
            <label className="we-field">
              <span>Size</span>
              <input
                type="range"
                min={120}
                max={300}
                value={map.playground.r}
                onChange={(e) => change({ ...map, playground: { ...map.playground, r: Number(e.target.value) } })}
              />
            </label>
            <p className="we-tip">Everyone is teleported here at the end; the podium stands at its top.</p>
          </section>

          <section>
            <h3>Location types</h3>
            <p className="we-tip">Each type keeps its rules; you choose its name and icon. A world has 3 of each.</p>
            {RESOURCE_TYPES.map((t) => {
              const n = counts.find(([k]) => k === t)![1];
              return (
                <div key={t} className="we-type">
                  <img src={`/icons/${typeIcon(map, t)}.svg`} alt="" />
                  <div className="we-type-body">
                    <div className="we-type-row">
                      <input
                        className="start-input"
                        maxLength={20}
                        placeholder={DEFAULT_TYPE_NAMES[t]}
                        value={map.names?.[t] ?? ""}
                        onChange={(e) => change({ ...map, names: { ...map.names, [t]: e.target.value } })}
                        aria-label={`Name for ${DEFAULT_TYPE_NAMES[t]}`}
                      />
                      <select
                        className="tp-select"
                        value={typeIcon(map, t)}
                        onChange={(e) => change({ ...map, icons: { ...map.icons, [t]: e.target.value } })}
                        aria-label={`Icon for ${DEFAULT_TYPE_NAMES[t]}`}
                      >
                        {ICON_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>
                    <small className={n === 3 ? "" : "we-bad"}>
                      {DEFAULT_TYPE_NAMES[t]}: {RULES[t]} · {n} of 3 placed
                    </small>
                  </div>
                </div>
              );
            })}
          </section>

          {world.problems.length > 0 && (
            <section>
              <h3>Still to fix before playing</h3>
              <ul className="we-problems">
                {world.problems.slice(0, 10).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              {dirty && <p className="we-tip">Save to check again.</p>}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

function Shape({ o, selected, onDown }: { o: Obstacle; selected?: boolean; onDown?(e: React.PointerEvent): void }) {
  const style = { fill: "rgba(217,48,37,0.28)", stroke: selected ? "#2f6fd8" : "#d93025", strokeWidth: selected ? 8 : 5, strokeDasharray: "16 10" };
  return o.w !== undefined ? (
    <rect x={o.x - o.w / 2} y={o.y - (o.h ?? 0) / 2} width={o.w} height={o.h} {...style} onPointerDown={onDown} className="we-drag" />
  ) : (
    <circle cx={o.x} cy={o.y} r={o.r} {...style} onPointerDown={onDown} className="we-drag" />
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange(v: number): void }) {
  return (
    <label className="we-field">
      <span>{label}</span>
      <input className="start-input" type="number" min={10} max={2400} value={value} onChange={(e) => onChange(Math.max(10, Number(e.target.value) || 10))} />
    </label>
  );
}

/** The blocked area being drawn: a rectangle between the two corners, or a circle from its centre. */
function drawn(d: { tool: "rect" | "circle"; x0: number; y0: number; x: number; y: number }): Obstacle | null {
  if (d.tool === "rect") {
    const w = Math.abs(d.x - d.x0);
    const h = Math.abs(d.y - d.y0);
    if (w < 20 || h < 20) return null;
    return { x: Math.round((d.x + d.x0) / 2), y: Math.round((d.y + d.y0) / 2), w, h };
  }
  const r = Math.round(Math.hypot(d.x - d.x0, d.y - d.y0));
  return r < 15 ? null : { x: d.x0, y: d.y0, r };
}

/** Same layout as the server: the podium at the top of the gathering place. */
const podiumFor = (g: { x: number; y: number }) => ({
  first: { x: g.x, y: g.y - 64 },
  second: { x: g.x - 60, y: g.y - 34 },
  third: { x: g.x + 60, y: g.y - 19 },
});

/** Fits the picture to the map (4:3, cropped to fill) and makes it a JPEG small enough to store. */
async function shrinkPicture(file: File, width: number, height: number): Promise<{ data: string; type: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file isn't a picture the browser can open. Try a JPEG or PNG."));
      i.src = url;
    });
    const w0 = img.naturalWidth || width;
    const h0 = img.naturalHeight || height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const s = Math.max(width / w0, height / h0);
    ctx.fillStyle = "#1e1f26";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, (width - w0 * s) / 2, (height - h0 * s) / 2, w0 * s, h0 * s);
    for (const q of [0.88, 0.8, 0.7, 0.6, 0.5]) {
      const data = canvas.toDataURL("image/jpeg", q).split(",")[1];
      if (data.length < 1_600_000) return { data, type: "image/jpeg" };
    }
    throw new Error("That picture is too detailed to store. Try a simpler or smaller picture.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
