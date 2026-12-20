import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  MapContainer,
  ImageOverlay,
  Marker,
  Polyline,
  Popup,
  ZoomControl,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MAP_HEIGHT,
  MAP_NODES,
  MAP_STALL_PINS,
  MAP_WIDTH,
  dijkstraRoute,
} from "./routing";
import Footprints from "lucide-react/dist/esm/icons/footprints.js";
import ArrowRight from "lucide-react/dist/esm/icons/arrow-right.js";
import Ticket from "lucide-react/dist/esm/icons/ticket.js";
import Snowflake from "lucide-react/dist/esm/icons/snowflake.js";

const BOUNDS = [
  [0, 0],
  [MAP_HEIGHT, MAP_WIDTH],
];

function FitMap() {
  const map = useMap();
  useEffect(() => {
    const fit = () => {
      map.invalidateSize();
      map.fitBounds(BOUNDS, { padding: [0, 0], animate: false });
    };
    fit();
    const t = setTimeout(fit, 120);
    window.addEventListener("resize", fit);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", fit);
    };
  }, [map]);
  return null;
}

function makeLabelIcon(stall, role, ticketEta) {
  const cls = [
    "fqFloatLabel",
    stall.indoor ? "indoor" : "outdoor",
    stall.paused ? "paused" : "",
    role === "mine" ? "mine" : "",
    role === "rec" ? "rec" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const etaVal = role === "mine" && ticketEta != null ? ticketEta : stall.eta;
  const wait = stall.paused ? "Paused" : `~${etaVal ?? "?"}m`;
  const badge =
    role === "mine"
      ? "YOU"
      : role === "rec"
        ? "WARM"
        : "";
  return L.divIcon({
    className: "fqPinWrap",
    html: `<div class="${cls}">${badge ? `<span class="fqFloatTag">${badge}</span>` : ""}<b>${stall.name}</b><small>${wait}</small></div>`,
    iconSize: [142, 34],
    iconAnchor: [71, 17],
    popupAnchor: [0, -18],
  });
}

function makeUserPulseIcon() {
  return L.divIcon({
    className: "fqPinWrap",
    html: `<div class="fqUserPulse" aria-label="Your location"><span class="fqPulseRing"></span><span class="fqPulseDot"></span></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function offsetReturnCoords(coords) {
  // Offset neatly beside the animated orange outbound route so both stay clearly visible
  return coords.map(([y, x]) => [y - 11, x + 9]);
}

export default function FestivalMap({ data, act, fresh, busy }) {
  const { stalls, ticket, plan, warmWindow } = data;
  const defaultFrom = ticket?.stall || "pizza";
  const defaultTo = plan?.id || (defaultFrom === "pizza" ? "cocoa" : "pizza");
  const [fromId, setFromId] = useState(defaultFrom);
  const [toId, setToId] = useState(defaultTo);

  const outbound = useMemo(() => dijkstraRoute(fromId, toId), [fromId, toId]);
  const returnRoute = useMemo(() => dijkstraRoute(toId, fromId), [fromId, toId]);
  const selectableNodes = [
    MAP_NODES.gate,
    ...stalls.map((s) => MAP_NODES[s.id]).filter(Boolean),
  ];
  const userPos = MAP_NODES[ticket?.stall || fromId]?.pos || MAP_NODES.gate.pos;
  const pulseIcon = useMemo(() => makeUserPulseIcon(), []);

  return (
    <main className="wrap mapPage">
      <section className="panel mapControls">
        <div className="between flex-wrap gap-3">
          <div>
            <div className="eyebrow">
              <Snowflake />
              Winter Carnival Map
            </div>
            <h2>Find warm breaks &amp; walking routes</h2>
          </div>
          {ticket && plan && fresh && (
            <button
              className="primary"
              onClick={() => {
                setFromId(ticket.stall);
                setToId(plan.id);
              }}
            >
              Show recommended break
            </button>
          )}
        </div>

        <div className="routeBar">
          <label>
            From
            <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {selectableNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            To
            <select value={toId} onChange={(e) => setToId(e.target.value)}>
              {selectableNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <div className="routeSummary">
            <Footprints />
            <span>
              <b>~{outbound.minutes} min</b> walk via{" "}
              {MAP_NODES[fromId]?.label || fromId} →{" "}
              {MAP_NODES[toId]?.label || toId}
            </span>
          </div>
        </div>

        {warmWindow?.risk && ticket && plan && fresh && (
          <div className={"riskInline " + warmWindow.risk.level.toLowerCase()}>
            <b>
              WarmWindow Risk: {warmWindow.risk.level} ({warmWindow.risk.percent}%)
            </b>
            <span>{warmWindow.risk.explanation}</span>
          </div>
        )}
      </section>

      <section className="panel mapFrame" aria-label="Interactive winter carnival map">
        <MapContainer
          crs={L.CRS.Simple}
          bounds={BOUNDS}
          maxBounds={[
            [-40, -40],
            [MAP_HEIGHT + 40, MAP_WIDTH + 40],
          ]}
          maxBoundsViscosity={0.9}
          center={[MAP_HEIGHT / 2, MAP_WIDTH / 2]}
          zoom={0}
          minZoom={-3}
          maxZoom={1.6}
          zoomSnap={0.05}
          zoomControl={false}
          scrollWheelZoom={true}
          className="fqLeaflet"
        >
          <ZoomControl position="bottomleft" />
          <FitMap />
          <ImageOverlay url="/festival-map.jpg" bounds={BOUNDS} />

          {/* Blue return route */}
          {returnRoute.coords.length > 1 && fromId !== toId && (
            <Polyline
              positions={offsetReturnCoords(returnRoute.coords)}
              pathOptions={{
                className: "fqRouteRet",
                color: "#38bdf8",
                weight: 4,
                opacity: 0.95,
                dashArray: "8 10",
                lineCap: "round",
              }}
            />
          )}

          {/* Animated orange dotted outbound route */}
          {outbound.coords.length > 1 && (
            <Polyline
              positions={outbound.coords}
              pathOptions={{
                className: "fqRouteOut",
                color: "#ff9900",
                weight: 6,
                opacity: 1,
                dashArray: "2 14",
                lineCap: "round",
                lineJoin: "round",
              }}
            />
          )}

          {/* Pulsing location marker on active walkway doorway */}
          <Marker position={userPos} icon={pulseIcon} interactive={false} />

          {/* Small floating stall labels with live wait badges */}
          {stalls.map((s) => {
            const labelPos = MAP_STALL_PINS[s.id] || s.mapPos || [350, 600];
            const role =
              ticket?.stall === s.id
                ? "mine"
                : fresh && plan?.id === s.id
                  ? "rec"
                  : "";
            return (
              <Marker
                key={s.id}
                position={labelPos}
                icon={makeLabelIcon(s, role, ticket?.eta)}
              >
                <Popup>
                  <div className="fqPopup">
                    <strong>{s.name}</strong>
                    <small>
                      {s.indoor ? "Indoor warm zone" : "Outdoor stall"} ·{" "}
                      {s.avgPriceInr === 0 ? "Free" : `₹${s.avgPriceInr} avg`}
                    </small>
                    <p>
                      {s.paused
                        ? "Queue paused"
                        : `Live: ~${s.eta} min (${s.waiting} waiting)`}
                    </p>
                    {s.aiPrediction && !s.paused && (
                      <small>
                        Estimated: ~{s.aiPrediction.eta} min ({s.aiPrediction.source === "rf-simulated" ? "simulated model" : "weighted avg"})
                      </small>
                    )}
                    <div className="fqPopupBtns">
                      <button
                        onClick={() => {
                          setToId(s.id);
                          if (fromId === s.id) setFromId(ticket?.stall || "gate");
                        }}
                      >
                        Walk here
                      </button>
                      {ticket?.stall === s.id ? (
                        <Link className="btn primary" to="/queue">
                          <Ticket /> {ticket.code}
                        </Link>
                      ) : !ticket && !s.paused ? (
                        <button
                          className="primary"
                          disabled={busy || !fresh}
                          onClick={() =>
                            act("/stalls/" + s.id + "/join", {}, "/queue")
                          }
                        >
                          Join <ArrowRight />
                        </button>
                      ) : (
                        <Link className="btn" to={"/stall/" + s.id}>
                          Details
                        </Link>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        <div className="mapLegend">
          <span><i className="dot outRoute" /> Outbound walking route</span>
          <span><i className="dot retRoute" /> Return route</span>
          <span><i className="dot pulseLegend" /> Your location</span>
          <span><i className="dot recDot" /> Recommended indoor break</span>
        </div>
      </section>
    </main>
  );
}
