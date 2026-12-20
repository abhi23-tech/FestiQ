import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import Snowflake from "lucide-react/dist/esm/icons/snowflake.js";
import Compass from "lucide-react/dist/esm/icons/compass.js";
import Users from "lucide-react/dist/esm/icons/users.js";
import CalendarDays from "lucide-react/dist/esm/icons/calendar-days.js";
import UserCircle from "lucide-react/dist/esm/icons/circle-user.js";
import MapPin from "lucide-react/dist/esm/icons/map-pin.js";
import ScanQrCode from "lucide-react/dist/esm/icons/scan-qr-code.js";
import Clock from "lucide-react/dist/esm/icons/clock.js";
import Search from "lucide-react/dist/esm/icons/search.js";
import Footprints from "lucide-react/dist/esm/icons/footprints.js";
import Coffee from "lucide-react/dist/esm/icons/coffee.js";
import ShieldCheck from "lucide-react/dist/esm/icons/shield-check.js";
import Download from "lucide-react/dist/esm/icons/download.js";
import ArrowRight from "lucide-react/dist/esm/icons/arrow-right.js";
import RefreshCw from "lucide-react/dist/esm/icons/refresh-cw.js";
import Ticket from "lucide-react/dist/esm/icons/ticket.js";
import Camera from "lucide-react/dist/esm/icons/camera.js";
import Store from "lucide-react/dist/esm/icons/store.js";
import ChevronDown from "lucide-react/dist/esm/icons/chevron-down.js";
import ChevronRight from "lucide-react/dist/esm/icons/chevron-right.js";
import LogIn from "lucide-react/dist/esm/icons/log-in.js";
import LogOut from "lucide-react/dist/esm/icons/log-out.js";
import ChartNoAxesCombined from "lucide-react/dist/esm/icons/chart-no-axes-combined.js";
import Heart from "lucide-react/dist/esm/icons/heart.js";
import House from "lucide-react/dist/esm/icons/house.js";
import Trees from "lucide-react/dist/esm/icons/trees.js";
import ArrowUpRight from "lucide-react/dist/esm/icons/arrow-up-right.js";
import BellRing from "lucide-react/dist/esm/icons/bell-ring.js";
import BellOff from "lucide-react/dist/esm/icons/bell-off.js";
import CircleCheck from "lucide-react/dist/esm/icons/circle-check.js";
import Hourglass from "lucide-react/dist/esm/icons/hourglass.js";
import Timer from "lucide-react/dist/esm/icons/timer.js";
import Pause from "lucide-react/dist/esm/icons/pause.js";
import Play from "lucide-react/dist/esm/icons/play.js";
import Plus from "lucide-react/dist/esm/icons/plus.js";
import Minus from "lucide-react/dist/esm/icons/minus.js";
import RotateCcw from "lucide-react/dist/esm/icons/rotate-ccw.js";
import CircleX from "lucide-react/dist/esm/icons/circle-x.js";
import Radio from "lucide-react/dist/esm/icons/radio.js";
import BadgeCheck from "lucide-react/dist/esm/icons/badge-check.js";
import Info from "lucide-react/dist/esm/icons/info.js";
import LockKeyhole from "lucide-react/dist/esm/icons/lock-keyhole.js";
import LayoutGrid from "lucide-react/dist/esm/icons/layout-grid.js";
import Volume2 from "lucide-react/dist/esm/icons/volume-2.js";
import VolumeX from "lucide-react/dist/esm/icons/volume-x.js";
import AlertTriangle from "lucide-react/dist/esm/icons/triangle-alert.js";
import ThermometerSnowflake from "lucide-react/dist/esm/icons/thermometer-snowflake.js";
import { QRCodeCanvas } from "qrcode.react";
import { api, login, demo, origin } from "./api";
import {
  parseQR,
  warmState,
  advice,
  pollIntervalMs,
  staleThresholdMs,
  withJitter,
} from "./rules";
import FestivalMap from "./FestivalMap";
import { RiskCard, CongestionPanel, PersonalizedPanel } from "./panels";
import "./style.css";

const tabs = [
  ["/explore", "Explore", Compass],
  ["/queue", "My queue", Users],
  ["/planner", "Planner", CalendarDays],
  ["/map", "Map", MapPin],
];
const activityLabels = {
  cocoa: "Collect cocoa",
  photo: "Take photo",
  bonfire: "Warm up indoors",
  crafts: "Make a craft",
};
const time = (t) => new Date(t * 1000).toLocaleTimeString();

function loadSaved() {
  try {
    const parsed = JSON.parse(localStorage.savedStalls || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function playReminderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    setTimeout(() => ctx.close?.(), 500);
  } catch {
    /* audio unavailable */
  }
}

function envClass(env) {
  if (!env) return "";
  if (env.mode === "sam") return "sam";
  if (env.mode === "aws") return "aws";
  return "sqlite";
}

function Header({ envInfo }) {
  const { pathname } = useLocation(),
    menu = useRef();
  useEffect(() => {
    menu.current.open = false;
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    const close = (e) => {
      if (!menu.current.contains(e.target) || e.key === "Escape")
        menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <header>
      <div className="wrap bar">
        <Link className="brand" to="/explore">
          <span>
            <Snowflake />
          </span>
          Festi<b>Q</b>
        </Link>
        <nav aria-label="Primary navigation">
          {tabs.map(([to, name, Icon]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                isActive || (to === "/explore" && pathname === "/")
                  ? "active"
                  : ""
              }
            >
              <Icon />
              {name}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          <small
            className={"demo " + envClass(envInfo)}
            title={envInfo ? `Storage: ${envInfo.storage}` : "Connecting to API"}
          >
            {envInfo ? envInfo.label : demo ? "Connecting…" : "AWS Cloud"}
          </small>
          <details ref={menu}>
            <summary aria-label="Staff menu">
              <UserCircle size={27} />
              <ChevronDown size={15} />
            </summary>
            <section className="panel">
              {[
                ["Login", LogIn],
                ["Vendor", Store],
                ["Admin", ChartNoAxesCombined],
              ].map(([n, I]) => (
                <Link key={n} to={"/" + n.toLowerCase()}>
                  <I />
                  {n}
                </Link>
              ))}
              {sessionStorage.staff && (
                <button
                  onClick={() => {
                    delete sessionStorage.staff;
                    location.assign("/login");
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              )}
            </section>
          </details>
        </div>
      </div>
    </header>
  );
}

function Sky() {
  return (
    <div className="snow" aria-hidden="true">
      {Array.from({ length: 52 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 43.2) % 100) + "%",
            top: ((i * i * 11.7) % 95) + "%",
            animationDelay: -i * 0.78 + "s",
            width: (i % 3) + 1 + "px",
          }}
        />
      ))}
    </div>
  );
}

function Status({ s }) {
  return (
    <small className={"status " + (s.paused ? "off" : "")}>
      {s.paused ? "Paused" : "Open"}
    </small>
  );
}

function SourceBadge({ source }) {
  if (!source) return null;
  return (
    <span className={"sourceBadge " + (source === "Observed" ? "observed" : "")}>
      {source}
    </span>
  );
}

function Banner({ title, kicker, children }) {
  return (
    <div className="banner">
      <Sky />
      <div className="wrap">
        <div>
          <div className="eyebrow">
            <Snowflake />
            {kicker}
          </div>
          <h1>{title}</h1>
        </div>
        {children}
      </div>
    </div>
  );
}

function Scanner({ stalls, close }) {
  const nav = useNavigate(),
    video = useRef();
  const [msg, set] = useState("Point your camera at a stall code.");
  useEffect(() => {
    let stream,
      done = false,
      timer;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    async function start() {
      try {
        if (!window.BarcodeDetector || !navigator.mediaDevices) throw Error();
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (done) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        async function tick() {
          if (done) return;
          try {
            const [r] = await detector.detect(video.current);
            if (done) return;
            if (r) {
              const to = parseQR(r.rawValue, origin, stalls);
              if (to) {
                close();
                nav(to);
                return;
              }
              set("Unknown code. Try a FestiQ stall.");
            }
            timer = setTimeout(tick, 350);
          } catch {
            stop();
            set("Use the stall list below.");
          }
        }
        tick();
      } catch {
        stop();
        set(
          "Camera unavailable or denied. Use your phone camera or choose a stall.",
        );
      }
    }
    start();
    return () => {
      done = true;
      stop();
      clearTimeout(timer);
    };
  }, []);
  return (
    <section
      className="panel my-4 scanner"
      ref={(el) => {
        if (el && !el.dataset.seen) {
          el.dataset.seen = "1";
          el.scrollIntoView({ block: "center" });
        }
      }}
    >
      <button className="float-right" onClick={close}>
        Close
      </button>
      <h2>Scan stall QR</h2>
      <p>{msg}</p>
      <video muted playsInline ref={video} className="max-w-full max-h-52" />
      <div className="flex flex-wrap gap-3">
        {stalls.map((s) => (
          <Link key={s.id} to={"/stall/" + s.id}>
            {s.name}
          </Link>
        ))}
      </div>
    </section>
  );
}

function Card({ s, t, act, saved, toggle, detail, lockActions }) {
  const mine = t?.stall === s.id;
  const isIndoor = Boolean(s.indoor);
  return (
    <article className={mine ? "mine" : ""}>
      <div className={"art " + s.id}>
        <Status s={s} />
        {toggle && (
          <button
            className="save"
            aria-pressed={saved}
            aria-label={"Save " + s.name}
            onClick={toggle}
          >
            <Heart fill={saved ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      <div className="pad">
        <div className="between">
          <h2>{s.name}</h2>
          <small className="place">
            {isIndoor ? <House /> : <Trees />}
            {isIndoor ? "Indoor" : "Outdoor"}
          </small>
        </div>
        <div className="facts">
          <span>
            <Clock />
            {s.paused ? "Paused" : "~" + (mine ? t.eta : s.eta) + " min wait"}
          </span>
          <span>
            <Users />
            {mine ? t.ahead + " ahead" : s.active + " in queue"}
          </span>
        </div>
        {detail && (
          <p className="warmNote">
            {s.category} · {s.avgPriceInr === 0 ? "Free" : `₹${s.avgPriceInr} avg`} · ETA source: {s.etaSource || "Seeded"}
            {s.aiPrediction && !s.paused && (
              <> · RF est.: ~{s.aiPrediction.eta} min ({s.aiPrediction.source === "rf-simulated" ? "simulated training" : "WMA fallback"})</>
            )}
          </p>
        )}
        {mine ? (
          <Link className="btn primary" to="/queue">
            <Ticket />
            View ticket · {t.code}
            <ArrowRight />
          </Link>
        ) : t && detail ? (
          <p>
            One queue at a time. Leave your current queue before joining here.
          </p>
        ) : t ? (
          <Link className="btn" to={"/stall/" + s.id}>
            Stall details
            <ArrowUpRight />
          </Link>
        ) : (
          <button
            className="primary w-full"
            disabled={s.paused || lockActions}
            onClick={() => act("/stalls/" + s.id + "/join", {}, "/queue")}
          >
            {s.paused ? "Queue paused" : "Join queue"}
            <ArrowRight />
          </button>
        )}
      </div>
    </article>
  );
}

function Explore({ data, act, path, fresh, busy }) {
  const [scan, setScan] = useState(false),
    [q, setQ] = useState(""),
    [filter, setFilter] = useState("All"),
    [saved, setSaved] = useState(loadSaved);
  const lockActions = busy || !fresh;
  const { stalls, ticket: t, plan, warmWindow } = data;
  function toggle(id) {
    const next = saved.includes(id)
      ? saved.filter((k) => k !== id)
      : [...saved, id];
    localStorage.savedStalls = JSON.stringify(next);
    setSaved(next);
  }
  if (path.startsWith("/stall/")) {
    const s = stalls.find((x) => "/stall/" + x.id === path);
    return (
      <>
        <Banner
          title={s ? "Confirm your stall" : "We couldn’t find that stall code."}
          kicker="Stall entry"
        />
        <main className="narrow">
          {s && (
            <>
              <Card
                s={s}
                t={t}
                act={act}
                detail
                lockActions={lockActions}
              />
              {!!s.walk && (
                <p className="center">
                  <Footprints />
                  {s.walk} min walk from Pizza Palace
                </p>
              )}
              {t && t.stall !== s.id && (
                <Link className="btn" to="/queue">
                  Already in a queue · View {t.code}
                </Link>
              )}
            </>
          )}
          <Link className="center" to="/">
            Explore all stalls <ArrowRight />
          </Link>
        </main>
      </>
    );
  }
  const list = stalls.filter(
    (s) =>
      s.name.toLowerCase().includes(q.trim().toLowerCase()) &&
      (filter === "All" ||
        filter === (s.indoor ? "Indoor" : "Outdoor") ||
        (filter === "Saved" && saved.includes(s.id))),
  );
  return (
    <>
      <div className="hero">
        <Sky />
        <div className="wrap">
          <div className="eyebrow">
            <MapPin />
            Pune, India
          </div>
          <h1>
            Winter <em>Carnival</em>
          </h1>
          <p>Leave the line. Keep your place.</p>
          <div className="heroActions">
            <button
              className="primary"
              aria-expanded={scan}
              onClick={() => setScan(!scan)}
            >
              <ScanQrCode />
              Scan stall QR
            </button>
            {t && (
              <Link to="/queue" className="pass">
                <Ticket />
                {t.code} · {advice(t, plan, fresh, warmWindow)}
                <ChevronRight />
              </Link>
            )}
          </div>
        </div>
      </div>
      <main className="wrap explore">
        {scan && <Scanner stalls={stalls} close={() => setScan(false)} />}
        <div className="tools">
          <h2>Explore stalls</h2>
          <div className="filters">
            {[
              ["All", LayoutGrid],
              ["Indoor", House],
              ["Outdoor", Trees],
              ["Saved", Heart],
            ].map(([f, I]) => (
              <button
                key={f}
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
              >
                <I />
                {f}
              </button>
            ))}
          </div>
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="Search stalls"
              placeholder="Search stalls"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        <div className="cards">
          {list.map((s) => (
            <Card
              key={s.id}
              s={s}
              t={t}
              act={act}
              saved={saved.includes(s.id)}
              toggle={() => toggle(s.id)}
              lockActions={lockActions}
            />
          ))}
        </div>
        {!list.length && (
          <section className="panel empty">
            <Search />
            <h2>
              {filter === "Saved" && !saved.length
                ? "Tap a heart to save a stall"
                : "No stalls match"}
            </h2>
            <button
              onClick={() => {
                setQ("");
                setFilter("All");
              }}
            >
              Clear filters
            </button>
          </section>
        )}
        <CongestionPanel refreshKey={data.now} />
      </main>
    </>
  );
}

function Countdown({ until, now }) {
  const [seconds, set] = useState(0);
  useEffect(() => {
    const start = performance.now();
    function tick() {
      set(
        Math.max(
          0,
          Math.ceil(until - now - (performance.now() - start) / 1000),
        ),
      );
    }
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [until, now]);
  return <b>{seconds}s</b>;
}

function ImpactPanel({ impact, primaryEta }) {
  if (!impact || !impact.potentialIndoorTime) return null;
  return (
    <div className="impactCard">
      <div className="eyebrow">
        <ThermometerSnowflake />
        Winter impact (scenario estimate)
      </div>
      <div className="impactGrid">
        <div>
          <small>Est. outdoor wait</small>
          <b>{primaryEta} min</b>
        </div>
        <div>
          <small>Potential indoor time</small>
          <b>{impact.potentialIndoorTime} min</b>
        </div>
        <div>
          <small>Walking round trip</small>
          <b>{impact.walkTime} min</b>
        </div>
        <div>
          <small>Return buffer</small>
          <b>{impact.buffer} min</b>
        </div>
      </div>
      <small className="warmNote">
        Potential reduction in outdoor waiting: {impact.potentialOutdoorReduction} min.
        Estimate only — not measured exposure or guaranteed service time.
      </small>
    </div>
  );
}

function WarmWindowCard({ t, s, warm, fresh, planner, dismiss, setDismiss }) {
  const state = warmState(warm, t, fresh);
  const plan = fresh ? warm?.plan : null;
  const dismissed = dismiss === t.id;
  const showBreak = state === "INDOOR_BREAK" && plan && !dismissed;

  return (
    <section className="panel warmCard" aria-label="WarmWindow recommendation">
      <div className="warmHead">
        <div className="eyebrow">
          <Snowflake />
          WarmWindow
        </div>
        <span className={"warmLive " + (fresh ? "" : "stale")}>
          {fresh ? "Live" : "Connection stale"}
        </span>
      </div>

      {state === "CONNECTION_STALE" ? (
        <>
          <h2 className="warmHeroStat">Connection outdated</h2>
          <div className="warmSummary">
            <AlertTriangle />
            <span>Stay nearby until fresh queue data returns.</span>
          </div>
          <p className="warmNote">
            Indoor break recommendations are withdrawn whenever queue updates are stale or offline.
          </p>
        </>
      ) : state === "RETURN_NOW" ? (
        <>
          <h2 className="warmHeroStat">Return now</h2>
          <div className="warmSummary">
            <BellRing />
            <span>{warm?.reason || `Head back to ${s.name}.`}</span>
          </div>
        </>
      ) : state === "SERVING" ? (
        <>
          <h2 className="warmHeroStat">In service</h2>
          <p className="warmNote">Your order is being prepared at {s.name}.</p>
        </>
      ) : (
        <>
          {warm?.changed && warm?.reason && (
            <div className="warmChange">
              <small>Your plan has changed</small>
              {warm.prevEta != null && t.eta != null && warm.prevEta !== t.eta && (
                <strong>
                  {warm.prevEta} min → {t.eta} min
                </strong>
              )}
              <p>{warm.reason}</p>
            </div>
          )}

          <h2 className="warmHeroStat">
            {t.paused
              ? "Queue paused"
              : `${t.eta} min until your turn`}
          </h2>

          {showBreak && planner ? (
            <>
              <div className="warmSummary">
                {plan.id === "cocoa" ? <Coffee /> : <Camera />}
                <div>
                  <strong>Time for a warm break</strong>
                  <div>
                    {plan.name} · {plan.indoor ? "Indoor" : "Outdoor"}
                  </div>
                </div>
              </div>
              <div>
                {[
                  ["Walk there", plan.walkOut, Footprints],
                  [plan.name + " queue", plan.queueEta, Clock],
                  [
                    activityLabels[plan.id] || "Collect order",
                    plan.activityDuration,
                    plan.id === "cocoa" ? Coffee : Camera,
                  ],
                  ["Walk back", plan.walkBack, Footprints],
                  ["Safety buffer", plan.buffer, ShieldCheck],
                ].map(([label, n, I]) => (
                  <div className="leg" key={label}>
                    <span>
                      <I />
                    </span>
                    {label}
                    <b>{n} min</b>
                  </div>
                ))}
              </div>
              <p className="warmNote">
                <strong>Potential indoor time: {plan.potentialIndoorTime} min.</strong>{" "}
                Suggestions only — destination waits can change. No second spot reserved.
              </p>
              <RiskCard risk={warm?.risk} />
              <ImpactPanel impact={warm.impact} primaryEta={t.eta} />
              <div className="between flex-wrap gap-2">
                <Link className="btn" to="/map">
                  <MapPin />
                  View route on map
                </Link>
                <small>Spare margin: {plan.spare} min</small>
                <button
                  className="textBtn"
                  onClick={() => setDismiss((sessionStorage.dismiss = t.id))}
                >
                  Dismiss
                </button>
              </div>
            </>
          ) : showBreak ? (
            <>
              <div className="warmSummary">
                {plan.id === "cocoa" ? <Coffee /> : <Camera />}
                <div>
                  <strong>Time for a warm break</strong>
                  <div>
                    {plan.name} · Indoor · {plan.walkOut} min walk each way
                  </div>
                </div>
              </div>
              <RiskCard risk={warm?.risk} />
              <p className="warmNote">
                Potential indoor time: <strong>{plan.potentialIndoorTime} min</strong> · Safety buffer: {plan.buffer} min · Spare: {plan.spare} min.
                No second spot reserved.
              </p>
              <div className="flex gap-2 flex-wrap">
                <Link className="btn primary" to="/planner">
                  View break plan
                  <ArrowRight />
                </Link>
                <Link className="btn" to="/map">
                  <MapPin />
                  Map route
                </Link>
              </div>
            </>
          ) : state === "INDOOR_BREAK" && dismissed ? (
            <div className="between">
              <p className="warmNote">Break suggestion dismissed.</p>
              <button
                onClick={() => {
                  delete sessionStorage.dismiss;
                  setDismiss(null);
                }}
              >
                Show suggestion
              </button>
            </div>
          ) : (
            <>
              <div className="warmSummary">
                <Hourglass />
                <span>Stay nearby</span>
              </div>
              {warm?.risk && <RiskCard risk={warm.risk} />}
              {!warm?.changed && warm?.reason && (
                <p className="warmNote">{warm.reason}</p>
              )}
              <p className="warmNote">
                Keep your ticket handy. WarmWindow recalculates automatically if wait times change.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Visitor({ data, act, path, fresh }) {
  const { ticket: t, plan, warmWindow, stalls, last, now, config } = data;
  const [dismiss, setDismiss] = useState(sessionStorage.dismiss);
  const [sound, setSound] = useState(localStorage.soundAlerts === "1");
  const prevStateRef = useRef(null);
  const [announcement, setAnnouncement] = useState("");
  const planner = path === "/planner",
    s = stalls.find((a) => a.id === t?.stall);
  const wState = warmState(warmWindow, t, fresh);
  const word = t && advice(t, plan, fresh, warmWindow),
    urgent = wState === "RETURN_NOW";

  useEffect(() => {
    if (!t) {
      prevStateRef.current = null;
      return;
    }
    const signature = `${t.id}:${wState}:${t.state}`;
    if (prevStateRef.current && prevStateRef.current !== signature) {
      if (wState === "RETURN_NOW") {
        setAnnouncement(`Return now to ${s?.name || "your stall"}.`);
        if (sound) playReminderChime();
        try {
          navigator.vibrate?.([180, 90, 180]);
        } catch {
          /* ignore */
        }
      } else if (wState === "CONNECTION_STALE") {
        setAnnouncement("Queue connection is stale. Stay nearby.");
      } else if (wState === "STAY_NEARBY" && prevStateRef.current.includes("INDOOR_BREAK")) {
        setAnnouncement("Your indoor break no longer fits. Stay nearby.");
      }
    }
    prevStateRef.current = signature;
  }, [t?.id, t?.state, wState, s?.name, sound]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.soundAlerts = next ? "1" : "0";
    if (next) playReminderChime();
  }

  return (
    <>
      <Banner
        title={planner ? "Planner" : "My queue"}
        kicker="Winter Carnival · Pune"
      />
      <div className="srOnly" role="status" aria-live="polite">
        {announcement}
      </div>
      {!t ? (
        <main className="narrow">
          <section className="panel empty">
            <Ticket />
            <h2>
              {last ? last.code + " · " + last.state : "No active ticket"}
            </h2>
            <p>Join a stall to see your wait and plan a warm indoor break.</p>
            <Link className="btn primary" to="/">
              Explore stalls
              <ArrowRight />
            </Link>
          </section>
        </main>
      ) : (
        <main className="wrap journey">
          <section className="panel ticket">
            <div className="stub">
              <div className="between">
                <div className="eyebrow">
                  <Ticket />
                  Carnival pass
                </div>
                <Snowflake />
              </div>
              <h2>{s.name}</h2>
              <strong>{t.code}</strong>
              <div className="between">
                <span>
                  <Users />
                  {t.ahead} ahead
                </span>
                <span>
                  <Clock />
                  {t.paused ? "Paused" : "~" + t.eta + " min wait"}
                </span>
              </div>
              <progress
                aria-label="Queue progress"
                value={Math.max(0, t.initial + 1 - t.ahead)}
                max={t.initial + 1}
              />
              <div className="between">
                <small>
                  {t.state} · {t.etaSource || "Seeded"}
                </small>
                <small>Updated {time(now)}</small>
              </div>
            </div>
            <div className={"decision " + (urgent ? "return" : "")}>
              <h2 role="alert">
                {urgent ? <BellRing /> : <CircleCheck />}
                {word}
              </h2>
              {["CALLED", "SERVING"].includes(t.state) && (
                <p>Counter {t.counter}</p>
              )}
              {fresh && ["CALLED", "GRACE"].includes(t.state) && (
                <p>
                  {t.state === "GRACE" ? "Reclaim" : "Check in"} by{" "}
                  {time(t.deadline)} ·{" "}
                  <Countdown until={t.deadline} now={now} />
                </p>
              )}
              {t.state === "GRACE" && (
                <button
                  className="primary"
                  onClick={() => act("/tickets/" + t.id + "/return")}
                >
                  I’m back · rejoin
                </button>
              )}
              {t.state === "WAITING" && (
                <p>
                  {config?.callWindowSeconds || 90}s call window ·{" "}
                  {config?.graceWindowSeconds || 120}s grace period
                </p>
              )}
            </div>
          </section>
          <div className="side grid gap-4">
            <WarmWindowCard
              t={t}
              s={s}
              warm={warmWindow}
              fresh={fresh}
              planner={planner}
              dismiss={dismiss}
              setDismiss={setDismiss}
            />
            <div className="soundBar">
              <small>
                {sound ? <BellRing className="inline mr-1" /> : <BellOff className="inline mr-1" />}
                Keep FestiQ open for live queue reminders.
              </small>
              <button aria-pressed={sound} onClick={toggleSound}>
                {sound ? <Volume2 /> : <VolumeX />}
                {sound ? "Sound on" : "Enable sound"}
              </button>
            </div>
            {planner ? (
              <Link className="center" to="/queue">
                <Ticket />
                View ticket
              </Link>
            ) : (
              t.state === "WAITING" && (
                <button
                  className="textBtn center"
                  onClick={() =>
                    confirm("Leave " + s.name + " and lose your place?") &&
                    act("/tickets/" + t.id + "/cancel")
                  }
                >
                  <CircleX />
                  Leave queue
                </button>
              )
            )}
          </div>
        </main>
      )}
      {planner && (
        <div className="wrap extraPlanner">
          <PersonalizedPanel currentStallId={t?.stall} refreshKey={now} />
        </div>
      )}
    </>
  );
}

function Login() {
  const nav = useNavigate(),
    [error, set] = useState(""),
    [pending, lock] = useState(false);
  return (
    <main className="login">
      <Sky />
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          lock(true);
          const f = new FormData(e.target);
          try {
            const role = await login(f.get("name"), f.get("password"));
            nav(role === "admin" ? "/admin" : "/vendor");
          } catch (err) {
            set(err.message);
            lock(false);
          }
        }}
      >
        <div className="eyebrow">
          <LockKeyhole />
          Winter Carnival · Pune
        </div>
        <h1>Staff sign in</h1>
        <label>
          Username
          <input
            name="name"
            autoComplete="username"
            placeholder="Enter username"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            name="password"
            placeholder="Enter password"
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
          <ArrowRight />
        </button>
        {demo && <p>Local accounts · vendor, barista, camera or admin</p>}
      </form>
    </main>
  );
}

function Metrics({ items }) {
  return (
    <div className="metrics">
      {items.map(([I, n, label]) => (
        <div key={label} className="panel">
          <I />
          <div>
            <strong>{n}</strong> {label}
          </div>
        </div>
      ))}
    </div>
  );
}

function Vendor({ data: s, act }) {
  const qr = useRef(),
    root = "/vendor/stalls/" + s.id,
    link = origin + "/stall/" + s.id;
  const busy = s.line.filter((t) => ["CALLED", "SERVING"].includes(t.state)),
    waiting = s.line.filter((t) => t.state === "WAITING");
  const callSec = s.config?.callWindowSeconds || 90;
  const graceSec = s.config?.graceWindowSeconds || 120;
  return (
    <>
      <Banner title={s.name} kicker="Vendor dashboard">
        <Status s={s} />
      </Banner>
      <main className="wrap">
        <Metrics
          items={[
            [Users, waiting.length, "waiting"],
            [Timer, s.paused ? "Paused" : "~" + s.eta + " min", "new arrivals"],
            [
              Store,
              s.counters,
              "active counter" + (s.counters === 1 ? "" : "s"),
            ],
            [BadgeCheck, s.served, "completed"],
          ]}
        />
        <div className="vendor">
          <section className="panel">
            <div className="between">
              <h2>Service desk</h2>
              <div className="flex items-center gap-2">
                <SourceBadge source={s.etaSource} />
                <small>Updated {time(s.now)}</small>
              </div>
            </div>
            {s.suggestion && (
              <div className="suggestBox">
                <strong>Counter optimization suggestion</strong>
                <p>
                  Current estimated wait: <b>{s.suggestion.currentEta} min</b> · With an additional counter:{" "}
                  <b>{s.suggestion.withExtraCounterEta} min</b> · Potential reduction:{" "}
                  <b>{s.suggestion.reduction} min</b>.
                </p>
              </div>
            )}
            {s.forecasts?.length > 0 && (
              <div className="vendorForecasts">
                {s.forecasts.map((f) => (
                  <div key={f.horizonMin} className="vfChip">
                    <small>{f.horizonMin === 0 ? "Now (live)" : `+${f.horizonMin} min (est.)`}</small>
                    <b>{f.paused ? "Paused" : `~${f.eta ?? 0} min · ${f.level}`}</b>
                    {f.counterAdvice && <small className="forecastAdvice">{f.counterAdvice}</small>}
                  </div>
                ))}
              </div>
            )}
            <div className="controls">
              <button
                onClick={() => act(root, { paused: !s.paused }, null, "PATCH")}
              >
                {s.paused ? <Play /> : <Pause />}
                {s.paused ? "Resume" : "Pause"}
              </button>
              <button
                disabled={busy.some((t) => t.counter === 2)}
                title={
                  busy.some((t) => t.counter === 2)
                    ? "Finish counter 2 first"
                    : ""
                }
                onClick={() =>
                  act(root, { counters: 3 - s.counters }, null, "PATCH")
                }
              >
                {s.counters === 1 ? <Plus /> : <Minus />}
                {s.counters === 1 ? "Open" : "Close"} second counter
              </button>
              <button
                className="primary"
                disabled={
                  s.paused || !waiting.length || busy.length >= s.counters
                }
                onClick={() => act(root + "/call-next")}
              >
                <BellRing />
                Call next
              </button>
            </div>
            <div className="stations">
              {Array.from({ length: s.counters }, (_, i) => {
                const t = busy.find((a) => a.counter === i + 1);
                return (
                  <div key={i}>
                    <small>Counter {i + 1}</small>
                    {t ? (
                      <>
                        <h3>
                          {t.code} · {t.state}
                        </h3>
                        {t.state === "CALLED" && (
                          <Countdown until={t.deadline} now={s.now} />
                        )}
                        <button
                          className="primary"
                          onClick={() =>
                            act(
                              "/vendor/tickets/" +
                                t.id +
                                (t.state === "CALLED" ? "/start" : "/complete"),
                            )
                          }
                        >
                          {t.state === "CALLED" ? "Start service" : "Complete"}
                        </button>
                        {t.state === "SERVING" && (
                          <button
                            className="secondaryBtn"
                            onClick={() =>
                              confirm(
                                `Mark ${t.code} abandoned and release Counter ${i + 1}?`,
                              ) && act("/vendor/tickets/" + t.id + "/recover")
                            }
                          >
                            Recover abandoned
                          </button>
                        )}
                      </>
                    ) : (
                      <h3>{s.paused ? "Paused" : "Available"}</h3>
                    )}
                  </div>
                );
              })}
            </div>
            <h3 className="eyebrow">
              <Radio />
              Ticket list
            </h3>
            {s.line.map((t) => (
              <div key={t.id} className="row">
                <b>{t.code}</b>
                <span>{t.state}</span>
                <small>
                  {t === waiting[0]
                    ? "Up next"
                    : t.state === "GRACE"
                      ? "Until " + time(t.deadline)
                      : busy.includes(t)
                        ? "Counter " + t.counter
                        : ""}
                </small>
              </div>
            ))}
            {!s.line.length && <p>Queue empty</p>}
            <p>
              Calls last {callSec} seconds. Missed calls free the counter and skip
              automatically after {graceSec} seconds of grace.
            </p>
          </section>
          <section className="panel grid justify-items-center gap-3">
            <h2>Stall QR</h2>
            <QRCodeCanvas ref={qr} size={205} marginSize={4} value={link} />
            <a className="break-all" href={link}>
              {link}
            </a>
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.download = s.id + ".png";
                a.href = qr.current.toDataURL();
                a.click();
              }}
            >
              <Download /> Download QR
            </button>
          </section>
        </div>
      </main>
    </>
  );
}

function Admin({ data: { rows }, act }) {
  const sum = (k) => rows.reduce((a, s) => a + (s[k] || 0), 0);
  const avg = (w, n) =>
    n ? (w / 60 / n).toFixed(1) + " min" : "Not enough observations";
  const [metric, set] = useState("active");
  const max = Math.max(1, ...rows.map((s) => s[metric] || 0));
  return (
    <>
      <Banner title="Event overview" kicker="Carnival administration" />
      <main className="wrap">
        <Metrics
          items={[
            [Store, rows.filter((s) => s.active).length, "active queues"],
            [BadgeCheck, sum("served"), "total served"],
            [Users, sum("observedServed"), "observed guests"],
            [Timer, avg(sum("waitSum"), sum("samples")), "observed wait"],
          ]}
        />
        <section className="panel chart">
          <div className="between">
            <h2>Stall comparison</h2>
            <div className="filters">
              {["active", "served", "cancelled"].map((k) => (
                <button
                  key={k}
                  aria-pressed={metric === k}
                  onClick={() => set(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          {rows.map((s) => (
            <div className="barRow" key={s.id}>
              <div className={"art " + s.id} />
              <div>
                <h3>{s.name}</h3>
                <small>
                  {s.paused ? "Paused" : "Open"} · {s.counters} counter
                  {s.counters === 1 ? "" : "s"}
                </small>
                <div className="analyticsMeta">
                  <SourceBadge source={s.etaSource} />
                  <span>Sim: {s.simulatedServed || 0}</span>
                  <span>Guest: {s.observedServed || 0}</span>
                  <span>Skip: {s.skipped || 0}</span>
                </div>
              </div>
              <div className="track">
                <i style={{ width: ((s[metric] || 0) / max) * 100 + "%" }} />
              </div>
              <b>{s[metric] || 0}</b>
              <small>Observed wait · {avg(s.waitSum, s.samples)}</small>
            </div>
          ))}
          <p>
            <Info /> Total served combines simulated fixture completions ({sum("simulatedServed")}) and
            actual guest completions ({sum("observedServed")}). Observed wait and service-duration history
            exclude synthetic fixtures. Queue counts are ticket totals, not measured physical crowd density.
          </p>
        </section>
        {demo && (
          <button
            className="textBtn center"
            onClick={() =>
              confirm("Reset all local queues?") && act("/admin/reset")
            }
          >
            <RotateCcw />
            Reset local demo
          </button>
        )}
      </main>
    </>
  );
}

function Page({ path, onEnv }) {
  const staff = ["/vendor", "/admin"].includes(path);
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [fresh, mark] = useState(false);
  const nav = useNavigate(),
    refresh = useRef(),
    pending = useRef(false),
    ticketRef = useRef(null);

  useEffect(() => {
    ticketRef.current = data?.ticket || null;
  }, [data?.ticket]);

  useEffect(() => {
    let timer,
      dead = false,
      running = false,
      again = false,
      backoff = 0,
      stale,
      stall,
      inflight;
    async function poll() {
      clearTimeout(timer);
      if (dead || document.hidden || path === "/login") return;
      if (running) {
        again = true;
        return inflight;
      }
      running = true;
      inflight = (async () => {
        try {
          if (path === "/vendor" && !stall)
            stall = (await api("/vendor/me", "GET", undefined, "staff")).stall;
          const r = staff
            ? await api(
                stall ? "/vendor/stalls/" + stall + "/queue" : "/admin/analytics",
                "GET",
                undefined,
                "staff",
              )
            : await api(path === "/planner" ? "/planner" : "/me/ticket");
          if (!dead && !again) {
            set(r);
            if (r.environment) onEnv(r.environment);
            fail("");
            mark(true);
            backoff = 0;
            const interval = pollIntervalMs(path, r.ticket || null);
            clearTimeout(stale);
            stale = setTimeout(() => mark(false), staleThresholdMs(interval));
          }
        } catch (e) {
          if (!dead) {
            fail(e.message);
            mark(false);
            backoff = backoff ? Math.min(60000, backoff * 2) : 8000;
          }
        } finally {
          running = false;
          if (!dead) {
            if (again) {
              again = false;
              await poll();
            } else {
              const base = backoff || pollIntervalMs(path, ticketRef.current);
              timer = setTimeout(poll, withJitter(base));
            }
          }
        }
      })();
      return inflight;
    }
    refresh.current = poll;
    poll();
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      dead = true;
      clearTimeout(timer);
      clearTimeout(stale);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [path]);

  async function act(route, body = {}, to, method = "POST") {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    try {
      await api(route, method, body, staff ? "staff" : "guest");
      if (to) nav(to);
      else await refresh.current();
    } catch (e) {
      fail(e.message);
      mark(false);
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  if (path === "/login") return <Login />;
  const props = { data, path, act, fresh, busy };
  const exploreRoute = !staff && !["/queue", "/planner"].includes(path);
  return (
    <>
      {(error || (data && !fresh)) && (
        <div role="alert" className="urgent">
          {error || "Stale data · stay nearby"}{" "}
          <button onClick={() => refresh.current()}>
            <RefreshCw />
            Retry
          </button>
          {staff && <Link to="/login">Staff sign in</Link>}
        </div>
      )}
      {data ? (
        path === "/map" ? (
          <FestivalMap {...props} />
        ) : exploreRoute ? (
          <Explore {...props} />
        ) : (
          <fieldset disabled={busy || !fresh}>
            {path === "/vendor" ? (
              <Vendor {...props} />
            ) : path === "/admin" ? (
              <Admin {...props} />
            ) : (
              <Visitor {...props} />
            )}
          </fieldset>
        )
      ) : (
        !error && (
          <main className="wrap">
            <Snowflake /> Loading carnival…
          </main>
        )
      )}
    </>
  );
}

function App() {
  const { pathname } = useLocation();
  const [envInfo, setEnvInfo] = useState(null);
  return (
    <>
      <Header envInfo={envInfo} />
      <Page key={pathname} path={pathname} onEnv={setEnvInfo} />
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
