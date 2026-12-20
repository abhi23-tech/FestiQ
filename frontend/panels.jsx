import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ShieldCheck from "lucide-react/dist/esm/icons/shield-check.js";
import AlertTriangle from "lucide-react/dist/esm/icons/triangle-alert.js";
import Sparkles from "lucide-react/dist/esm/icons/sparkles.js";
import TrendingUp from "lucide-react/dist/esm/icons/trending-up.js";
import MapPin from "lucide-react/dist/esm/icons/map-pin.js";
import ArrowRight from "lucide-react/dist/esm/icons/arrow-right.js";
import { api } from "./api";

const INTEREST_OPTIONS = [
  ["warm", "Warm"],
  ["drinks", "Drinks"],
  ["food", "Food"],
  ["sweet", "Sweet"],
  ["photos", "Photos"],
  ["creative", "Creative"],
  ["relax", "Relax"],
];

function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.festiqPrefs || "{}");
    return {
      interests: Array.isArray(raw.interests) ? raw.interests : ["warm", "drinks"],
      budget: typeof raw.budget === "number" ? raw.budget : 150,
      time: typeof raw.time === "number" ? raw.time : 20,
      walk: typeof raw.walk === "number" ? raw.walk : 2,
      indoor: raw.indoor !== false,
    };
  } catch {
    return {
      interests: ["warm", "drinks"],
      budget: 150,
      time: 20,
      walk: 2,
      indoor: true,
    };
  }
}

export function RiskCard({ risk }) {
  if (!risk) return null;
  const lvl = (risk.level || "Medium").toLowerCase();
  const Icon = risk.level === "Low" ? ShieldCheck : AlertTriangle;
  return (
    <div className={"riskCard " + lvl} aria-label="Missed-turn risk prediction">
      <div className="between">
        <div className="flex items-center gap-2">
          <Icon />
          <strong>Missed-turn risk: {risk.level}</strong>
        </div>
        <span className="riskPct">{risk.percent}%</span>
      </div>
      <p>{risk.explanation}</p>
      <div className="riskMeta">
        <span>Monte Carlo · {risk.trials} runs</span>
        <span>Avg. return buffer: {risk.expectedReturnBufferMin} min</span>
        <span>Variance: {risk.variabilitySource}</span>
      </div>
      {risk.drivers?.length > 0 && (
        <ul className="riskDrivers">
          {risk.drivers.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CongestionPanel({ refreshKey }) {
  const [horizon, setHorizon] = useState(0);
  const [forecast, setForecast] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let dead = false;
    api("/forecast", "GET", undefined, "none")
      .then((res) => {
        if (!dead) {
          setForecast(res);
          setErr("");
        }
      })
      .catch((e) => {
        if (!dead) setErr(e.message);
      });
    return () => {
      dead = true;
    };
  }, [refreshKey]);

  if (err || !forecast) return null;
  return (
    <section className="panel forecastPanel" aria-label="Predictive queue congestion">
      <div className="between flex-wrap gap-3">
        <div>
          <div className="eyebrow">
            <TrendingUp />
            Predictive Queue Congestion
          </div>
          <h2>{horizon === 0 ? "Live queue status" : `Estimated forecast (+${horizon} min)`}</h2>
        </div>
        <div className="filters">
          {[0, 15, 30].map((h) => (
            <button
              key={h}
              aria-pressed={horizon === h}
              onClick={() => setHorizon(h)}
            >
              {h === 0 ? "Now" : `+${h} min`}
            </button>
          ))}
        </div>
      </div>

      <div className="forecastGrid">
        {forecast.rows.map((row) => {
          const item = row.horizons.find((x) => x.horizonMin === horizon) || row.horizons[0];
          const lvl = item.level.toLowerCase();
          return (
            <div className={"forecastTile " + lvl} key={row.id}>
              <div className="between">
                <b>{row.name}</b>
                <span className={"congBadge " + lvl}>{item.level}</span>
              </div>
              <div className="forecastNums">
                <span>
                  {item.paused ? "Paused" : `~${item.eta ?? 0} min`}
                </span>
                <small>{item.projectedWaiting} waiting</small>
              </div>
              {item.counterAdvice && (
                <small className="forecastAdvice">{item.counterAdvice}</small>
              )}
            </div>
          );
        })}
      </div>

      <p className="warmNote">
        {horizon === 0
          ? "Live queue data shown alongside Random Forest check (trained on simulated data)."
          : forecast.disclaimer}
      </p>
    </section>
  );
}

export function PersonalizedPanel({ currentStallId, refreshKey }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [recs, setRecs] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      localStorage.festiqPrefs = JSON.stringify(prefs);
    } catch {
      /* ignore */
    }
    let dead = false;
    setLoading(true);
    const params = new URLSearchParams({
      interests: prefs.interests.join(","),
      budget: String(prefs.budget),
      time: String(prefs.time),
      walk: String(prefs.walk),
      indoor: prefs.indoor ? "1" : "0",
    });
    if (currentStallId) params.set("current", currentStallId);
    api("/recommendations?" + params.toString(), "GET", undefined, "none")
      .then((res) => {
        if (!dead) setRecs(res.recommendations || []);
      })
      .catch(() => {
        if (!dead) setRecs([]);
      })
      .finally(() => {
        if (!dead) setLoading(false);
      });
    return () => {
      dead = true;
    };
  }, [prefs, currentStallId, refreshKey]);

  function toggleInterest(tag) {
    setPrefs((prev) => ({
      ...prev,
      interests: prev.interests.includes(tag)
        ? prev.interests.filter((x) => x !== tag)
        : [...prev.interests, tag],
    }));
  }

  return (
    <section className="panel recsPanel" aria-label="Personalized festival recommendations">
      <div className="eyebrow">
        <Sparkles />
        Personalized Recommendations
      </div>
      <h2>Tailored to your break</h2>

      <div className="prefRow">
        <div className="filters">
          {INTEREST_OPTIONS.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={prefs.interests.includes(id)}
              onClick={() => toggleInterest(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="prefSelects">
          <label>
            Budget
            <select
              value={prefs.budget}
              onChange={(e) => setPrefs((p) => ({ ...p, budget: Number(e.target.value) }))}
            >
              <option value={0}>Free only</option>
              <option value={100}>Up to ₹100</option>
              <option value={150}>Up to ₹150</option>
              <option value={250}>Up to ₹250</option>
            </select>
          </label>
          <label>
            Available
            <select
              value={prefs.time}
              onChange={(e) => setPrefs((p) => ({ ...p, time: Number(e.target.value) }))}
            >
              <option value={10}>10 min</option>
              <option value={15}>15 min</option>
              <option value={20}>20 min</option>
              <option value={30}>30+ min</option>
            </select>
          </label>
          <label>
            Max walk
            <select
              value={prefs.walk}
              onChange={(e) => setPrefs((p) => ({ ...p, walk: Number(e.target.value) }))}
            >
              <option value={1}>1 min</option>
              <option value={2}>2 min</option>
              <option value={3}>3+ min</option>
            </select>
          </label>
          <button
            className="indoorToggle"
            aria-pressed={prefs.indoor}
            onClick={() => setPrefs((p) => ({ ...p, indoor: !p.indoor }))}
          >
            {prefs.indoor ? "Indoor preferred" : "Indoor or outdoor"}
          </button>
        </div>
      </div>

      {loading && !recs.length ? (
        <p className="warmNote">Updating recommendations…</p>
      ) : (
        <div className="recsList">
          {recs.slice(0, 3).map((r) => (
            <div className="recItem" key={r.id}>
              <div className="between">
                <div>
                  <strong>{r.name}</strong>
                  <small>
                    {r.indoor ? "Indoor" : "Outdoor"} · {r.avgPriceInr === 0 ? "Free" : `₹${r.avgPriceInr}`} · ~{r.eta} min queue
                  </small>
                </div>
                <span className="recScore">{r.score}% match</span>
              </div>
              <p className="warmNote">{r.reasons.join(" · ")}</p>
              <div className="flex gap-2 flex-wrap">
                <Link className="btn" to={"/stall/" + r.id}>
                  View <ArrowRight />
                </Link>
                <Link className="btn" to="/map">
                  <MapPin /> Map
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
