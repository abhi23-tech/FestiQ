import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  MapContainer,
  ImageOverlay,
  Marker,
  Polyline,
  Popup,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MAP_HEIGHT, MAP_NODES, MAP_WIDTH, dijkstraRoute } from "./routing";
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
    map.fitBounds(BOUNDS, { padding: [16, 16] });
  }, [map]);
  return null;
}

function makeMarkerIcon(stall, role) {
  const cls = [
    "fqPin",
    stall.indoor ? "indoor" : "outdoor",
    stall.paused ? "paused" : "",
    role === "mine" ? "mine" : "",
    role === "rec" ? "rec" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const wait = stall.paused ? "Paused" : `${stall.eta ?? "?"}m`;
  const tag = role === "mine" ? "YOU" : role === "rec" ? "WARM" : stall.indoor ? "IN" : "OUT";
  return L.divIcon({
    className: "fqPinWrap",
    html: `<div class="${cls}"><span class="fqPinTag">${tag}</span><b>${stall.name}</b><small>${wait}</small></div>`,
    iconSize: [128, 56],
    iconAnchor: [64, 28],
    popupAnchor: [0, -28],
  });
}

export default function FestivalMap({ data, act, fresh, busy }) {
  const { stalls, ticket, plan, warmWindow } = data;
  const defaultFrom = ticket?.stall || "gate";
  const defaultTo = plan?.id || (defaultFrom === "pizza" ? "cocoa" : "pizza");
  const [fromId, setFromId] = useState(defaultFrom);
  const [toId, setToId] = useState(defaultTo);

  const outbound = useMemo(() => dijkstraRoute(fromId, toId), [fromId, toId]);
  const returnRoute = useMemo(() => dijkstraRoute(toId, fromId), [fromId, toId]);
  const routeNodes = Object.values(MAP_NODES);

  return (
    <main className="wrap mapPage">
      <div className="panel mapControls">
        <div className="between flex-wrap gap-3">
          <div>
            <div className="eyebrow">
              <Snowflake />
              Smart Festival Map · Dijkstra Routing
            </div>
            <h2>Winter Carnival Grounds</h2>
          </div>
          {ticket && plan && fresh && (
            <button
              className="primary"
              onClick={() => {
                setFromId(ticket.stall);
                setToId(plan.id);
              }}
            >
              Highlight WarmWindow route
            </button>
          )}
        </div>

        <div className="routeBar">
          <label>
            From
            <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {routeNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            To
            <select value={toId} onChange={(e) => setToId(e.target.value)}>
              {routeNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <div className="routeSummary">
            <Footprints />
            <span>
              <b>{outbound.minutes} min</b> walk ({outbound.path.map((id) => MAP_NODES[id]?.label || id).join(" → ")})
            </span>
          </div>
        </div>

        {warmWindow?.risk && ticket && plan && fresh && (
          <div className={"riskInline " + warmWindow.risk.level.toLowerCase()}>
            <b>WarmWindow Risk: {warmWindow.risk.level} ({warmWindow.risk.percent}%)</b>
            <span>{warmWindow.risk.explanation}</span>
          </div>
        )}
      </div>

      <section className="panel mapFrame" aria-label="Interactive winter carnival map">
        <MapContainer
          crs={L.CRS.Simple}
          bounds={BOUNDS}
          maxBounds={[
            [-60, -80],
            [MAP_HEIGHT + 60, MAP_WIDTH + 80],
          ]}
          center={[350, 590]}
          zoom={-0.6}
          minZoom={-2}
          maxZoom={1.2}
          scrollWheelZoom={false}
          className="fqLeaflet"
        >
          <FitMap />
          <ImageOverlay url="/festival-map.svg" bounds={BOUNDS} />

          {outbound.coords.length > 1 && (
            <Polyline
              positions={outbound.coords}
              pathOptions={{ color: "#ff9900", weight: 5, opacity: 0.95 }}
            />
          )}
          {returnRoute.coords.length > 1 && fromId !== toId && (
            <Polyline
              positions={returnRoute.coords}
              pathOptions={{
                color: "#84ceff",
                weight: 3,
                opacity: 0.85,
                dashArray: "8 8",
              }}
            />
          )}

          {stalls.map((s) => {
            const node = MAP_NODES[s.id];
            const pos = node?.pos || s.mapPos || [350, 600];
            const role =
              ticket?.stall === s.id
                ? "mine"
                : fresh && plan?.id === s.id
                  ? "rec"
                  : "";
            return (
              <Marker
                key={s.id}
                position={pos}
                icon={makeMarkerIcon(s, role)}
              >
                <Popup>
                  <div className="fqPopup">
                    <strong>{s.name}</strong>
                    <small>
                      {s.indoor ? "Indoor warm zone" : "Outdoor"} ·{" "}
                      {s.avgPriceInr === 0 ? "Free" : `₹${s.avgPriceInr} avg`}
                    </small>
                    <p>
                      {s.paused
                        ? "Queue paused"
                        : `Live: ~${s.eta} min (${s.waiting} waiting)`}
                    </p>
                    {s.aiPrediction && !s.paused && (
                      <small>
                        RF est.: ~{s.aiPrediction.eta} min ({s.aiPrediction.source === "rf-simulated" ? "simulated training" : "WMA fallback"})
                      </small>
                    )}
                    <div className="fqPopupBtns">
                      <button
                        onClick={() => {
                          setToId(s.id);
                          if (fromId === s.id) setFromId(ticket?.stall || "gate");
                        }}
                      >
                        Route here
                      </button>
                      {ticket?.stall === s.id ? (
                        <Link className="btn primary" to="/queue">
                          <Ticket /> {ticket.code}
                        </Link>
                      ) : !ticket && !s.paused ? (
                        <button
                          className="primary"
                          disabled={busy || !fresh}
                          onClick={() => act("/stalls/" + s.id + "/join", {}, "/queue")}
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
          <span><i className="dot outRoute" /> Outbound route (Dijkstra)</span>
          <span><i className="dot retRoute" /> Return route</span>
          <span><i className="dot recDot" /> Recommended indoor break</span>
          <span><i className="dot mineDot" /> Your active stall</span>
        </div>
      </section>
    </main>
  );
}
