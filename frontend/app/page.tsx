"use client";
import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Heart,
  Maximize,
  Monitor,
  Store,
  LockKeyhole,
  Check,
  X,
  ScanLine,
  Sparkles,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { gsap } from "gsap";
import { request, errorText, type Garment, type Grant } from "./api";
import { Meter } from "./meter";
import { Overlay } from "./overlay";
type Phase =
  | "idle"
  | "starting"
  | "permission"
  | "position"
  | "processing"
  | "result"
  | "failed";
function revoke(token: string) {
  if (token) void request("session", token, "DELETE").catch(() => {});
}
export default function Studio() {
  const [items, setItems] = useState<Garment[]>([]),
    [loading, setLoading] = useState("Loading collection…"),
    [category, filter] = useState("All"),
    [saved, save] = useState<string[]>([]),
    [favorites, showSaved] = useState(false),
    [selected, pick] = useState<Garment>(),
    [phase, set] = useState<Phase>("idle"),
    [notice, say] = useState(""),
    [kiosk, mode] = useState(false),
    [zoom, scale] = useState(100);
  const video = useRef<HTMLVideoElement>(null),
    stage = useRef<HTMLDivElement>(null),
    stream = useRef<MediaStream | null>(null),
    token = useRef(""),
    generation = useRef(0),
    revision = useRef(0),
    timer = useRef<number>(0),
    job = useRef<AbortController | null>(null),
    current = useRef<Garment | undefined>(undefined);
  const live = ["position", "processing", "result", "failed"].includes(phase);
  async function load() {
    setLoading("Loading collection…");
    try {
      const rows = await request<Garment[]>("catalog");
      setItems(rows);
      setLoading(rows.length ? "" : "No garments available.");
      if (!current.current) {
        current.current =
          rows.find(
            (x) => x.id === new URLSearchParams(location.search).get("try"),
          ) ?? rows[0];
        pick(current.current);
      }
    } catch {
      setLoading("Catalog unavailable.");
    }
  }
  function end(reason = "Session ended.") {
    generation.current++;
    revision.current++;
    job.current?.abort();
    clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    revoke(token.current);
    token.current = "";
    set("idle");
    say(reason);
    scale(100);
    filter("All");
    showSaved(false);
    save([]);
    current.current = undefined;
    pick(undefined);
    if (document.fullscreenElement) void document.exitFullscreen();
  }
  useEffect(() => {
    mode(location.pathname === "/kiosk" || location.search.includes("kiosk"));
    void load();
    const leave = () => end();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      end("");
    };
  }, []);
  useEffect(() => {
    if (!kiosk) return;
    let id: number;
    function reset() {
      clearTimeout(id);
      id = window.setTimeout(
        () => end("Studio reset after inactivity."),
        90000,
      );
    }
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [kiosk]);
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      if (!document.querySelector(".tile")) return;
      gsap.from(".tile", {
        y: 10,
        opacity: 0,
        duration: 0.25,
        stagger: 0.025,
        ease: "power2.out",
        clearProps: "all",
      });
    });
    return () => mm.revert();
  }, [items, category, favorites]);
  async function start() {
    const g = ++generation.current;
    set("starting");
    say("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        end("Camera unavailable. Use localhost or HTTPS.");
        return;
      }
      const grant = await request<Grant>("sessions", "", "POST");
      if (g !== generation.current) {
        revoke(grant.token);
        return;
      }
      token.current = grant.token;
      timer.current = window.setTimeout(
        () => end("Session expired."),
        grant.expires_in * 1000,
      );
      set("permission");
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 } },
        audio: false,
      });
      if (g !== generation.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      media.getVideoTracks()[0].onended = () => {
        if (g === generation.current) end("Camera disconnected.");
      };
      const t = performance.now();
      video.current!.srcObject = media;
      await video.current!.play();
      if (g === generation.current) {
        performance.measure("preview-after-grant", { start: t });
        set("position");
      }
    } catch (e) {
      if (g === generation.current)
        end(
          token.current
            ? e instanceof DOMException && e.name === "NotAllowedError"
              ? "Camera denied. Allow access in browser settings."
              : "Camera unavailable. Check your device."
            : errorText(e),
        );
    }
  }
  function choose(item?: Garment) {
    current.current = item;
    pick(item);
    const started = performance.now();
    requestAnimationFrame(() =>
      performance.measure("selection-next-frame", { start: started }),
    );
    if (item && live && phase !== "position") void renderItem(item);
  }
  async function renderItem(item: Garment) {
    const rev = ++revision.current,
      t = performance.now();
    job.current?.abort();
    const controller = (job.current = new AbortController());
    set("processing");
    say("");
    try {
      const response = await request<{ revision: number; garment_id: string }>(
        "select",
        token.current,
        "POST",
        { revision: rev, garment_id: item.id },
        AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      );
      if (rev !== revision.current) return;
      if (response.revision !== rev || response.garment_id !== item.id)
        throw Error();
      performance.measure("simulation-response", { start: t });
      set("result");
    } catch (e) {
      if (rev !== revision.current) return;
      if (e === 401 || e === 410) {
        end("Session expired.");
        return;
      }
      say(errorText(e));
      set("failed");
    }
  }
  const visible = items.filter(
    (x) =>
      (!favorites || saved.includes(x.id)) &&
      (category === "All" || x.category === category),
  );
  return (
    <>
      <header>
        <div className="bar">
          <strong className="brand">
            <svg width="36" height="36" viewBox="0 0 40 40" fill="#7043f5">
              <path d="M3 35 14 5Q15 2 19 2H39L35 12H21L13 35Z" />
              <path d="M20 17H33L29 27H16Z" fill="#ad84ff" />
            </svg>
            FashionTryon
          </strong>
          <nav>
            {!kiosk && (
              <a href="/shop" style={{ padding: "8px 14px" }}>
                Shop
              </a>
            )}
            {["Studio", "Saved"].map((label, i) => (
              <button
                key={label}
                aria-pressed={favorites === !!i}
                onClick={() => {
                  showSaved(!!i);
                  filter("All");
                }}
              >
                {i ? <Heart /> : <ScanLine />}
                {label}
                {i && saved.length ? " (" + saved.length + ")" : ""}
              </button>
            ))}
          </nav>
          <div className="actions">
            <a href={kiosk ? "/" : "/kiosk"}>
              <Monitor />
              {kiosk ? "Exit kiosk" : "Kiosk mode"}
            </a>
            {!kiosk && (
              <a
                className="circle"
                aria-label="Retailer admin"
                title="Retailer admin"
                href="/admin"
              >
                <Store />
              </a>
            )}
          </div>
        </div>
      </header>
      <main>
        <div className="heading">
          <h1>{kiosk ? "In-store mirror" : "Try-on studio"}</h1>
          <span
            className="badge"
            title="A movable 2D overlay. No AI clothing replacement."
          >
            <Sparkles /> Simulator mode
          </span>
        </div>
        <div className="workspace">
          <div
            className="stage"
            ref={stage}
            style={{ "--scale": zoom / 100 } as React.CSSProperties}
          >
            <video ref={video} muted playsInline hidden={!live} />
            {phase === "result" && selected && <Overlay src={selected.image} />}
            <div className="top">
              {live && video.current && <Meter video={video.current} />}
              <span>
                <i />
                {live ? "Live camera" : "Sample model"}
              </span>
              <button
                className="circle"
                aria-label="Toggle fullscreen"
                onClick={() =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : stage.current?.requestFullscreen?.()
                }
              >
                <Maximize />
              </button>
            </div>
            {phase === "position" && <div className="guide" />}
            <div className="bottom" aria-live="polite">
              {notice && <b>{notice}</b>}
              {phase === "idle" ? (
                <>
                  <button className="primary" onClick={start}>
                    <Camera />
                    {notice ? "Restart camera" : "Start camera"}
                  </button>
                  <small>
                    <LockKeyhole />
                    Your camera stays on this device
                  </small>
                </>
              ) : (
                <>
                  {phase === "position" && (
                    <>
                      <b>Center your shoulders in the frame</b>
                      <button
                        className="primary"
                        disabled={!selected}
                        onClick={() => selected && renderItem(selected)}
                      >
                        {selected ? "Try " + selected.name : "Select a garment"}
                      </button>
                    </>
                  )}
                  {phase === "result" && (
                    <div className="adjust">
                      <button
                        aria-label="Shrink"
                        onClick={() => scale(Math.max(40, zoom - 10))}
                      >
                        <ZoomOut />
                      </button>
                      Simulated · Drag to move
                      <button
                        aria-label="Enlarge"
                        onClick={() => scale(Math.min(180, zoom + 10))}
                      >
                        <ZoomIn />
                      </button>
                    </div>
                  )}
                  {phase === "processing" && (
                    <b>Simulating {selected?.name}…</b>
                  )}
                  {phase === "starting" && <b>Starting session…</b>}
                  {phase === "permission" && (
                    <b>Allow camera access to continue</b>
                  )}
                  {phase === "failed" && (
                    <button
                      className="primary"
                      onClick={() => selected && renderItem(selected)}
                    >
                      <RotateCcw />
                      Retry
                    </button>
                  )}
                  <button className="stop" onClick={() => end()}>
                    <X />
                    End session
                  </button>
                </>
              )}
            </div>
          </div>
          <section>
            <div className="sectionTitle">
              <h2>{favorites ? "Saved looks" : "Wardrobe"}</h2>
              <span>{visible.length} items</span>
            </div>
            <div className="tabs">
              {["All", ...new Set(items.map((x) => x.category))].map((c) => (
                <button
                  key={c}
                  aria-pressed={category === c}
                  onClick={() => filter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="grid" key={category + favorites}>
              {!visible.length && (
                <div className="empty">
                  {loading || "No saved pieces here yet."}
                  <button onClick={() => (loading ? load() : showSaved(false))}>
                    {loading ? "Reload catalog" : "Browse wardrobe"}
                  </button>
                </div>
              )}
              {visible.map((item) => {
                const liked = saved.includes(item.id),
                  active = item.id === selected?.id;
                return (
                  <article key={item.id} className="tile">
                    <button
                      className="product"
                      aria-pressed={active}
                      onClick={() => {
                        choose(item);
                        if (matchMedia("(max-width:840px)").matches)
                          stage.current?.scrollIntoView({ block: "start" });
                      }}
                    >
                      <img alt="" src={item.image} />
                      <span>{item.name}</span>
                      {active && (
                        <em>
                          <Check />
                        </em>
                      )}
                    </button>
                    <button
                      className="like"
                      aria-label={"Save " + item.name}
                      aria-pressed={liked}
                      onClick={() =>
                        save(
                          liked
                            ? saved.filter((id) => id !== item.id)
                            : [...saved, item.id],
                        )
                      }
                    >
                      <Heart fill={liked ? "currentColor" : "none"} />
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
