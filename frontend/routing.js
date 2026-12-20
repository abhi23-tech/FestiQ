// Calibrated CRS.Simple pathway graph for frontend/public/festival-map.jpg (1344 x 756)
// Every node sits on an illustrated cobblestone walkway or stall doorway so routes never cross buildings.

export const MAP_WIDTH = 1344;
export const MAP_HEIGHT = 756;

// Floating label anchor positions (centered cleanly over/above each distinct illustrated building)
export const MAP_STALL_PINS = {
  pizza: [648, 290],
  waffles: [358, 255],
  cocoa: [724, 905],
  bonfire: [565, 1110],
  photo: [262, 800],
  crafts: [326, 1130],
};

// Graph nodes strictly aligned to the illustrated cobblestone pathways (Leaflet CRS.Simple [y, x])
export const MAP_NODES = {
  gate: { id: "gate", label: "Main Gate", pos: [88, 240], stall: false },
  waffles: { id: "waffles", label: "Waffle House", pos: [172, 368], stall: true },
  pizza: { id: "pizza", label: "Pizza Palace", pos: [478, 342], stall: true },
  cocoa: { id: "cocoa", label: "Hot Chocolate", pos: [484, 838], stall: true },
  bonfire: { id: "bonfire", label: "Bonfire Lounge", pos: [412, 1068], stall: true },
  photo: { id: "photo", label: "Photo Booth", pos: [208, 882], stall: true },
  crafts: { id: "crafts", label: "Craft Corner", pos: [168, 1098], stall: true },

  // Cobblestone plaza loop & junction waypoints (keep paths strictly on stone walkways)
  nw_entry: { id: "nw_entry", label: "West Walk", pos: [425, 432], stall: false },
  w_ring: { id: "w_ring", label: "West Plaza", pos: [370, 480], stall: false },
  sw_ring: { id: "sw_ring", label: "Southwest Plaza", pos: [272, 514], stall: false },
  sw_walk: { id: "sw_walk", label: "Pastry Walk", pos: [222, 435], stall: false },
  s_ring: { id: "s_ring", label: "South Plaza", pos: [212, 650], stall: false },
  se_ring: { id: "se_ring", label: "Southeast Plaza", pos: [262, 792], stall: false },
  e_ring: { id: "e_ring", label: "East Plaza", pos: [358, 832], stall: false },
  ne_ring: { id: "ne_ring", label: "Northeast Plaza", pos: [436, 798], stall: false },
  e_lane: { id: "e_lane", label: "Fireplace Path", pos: [406, 955], stall: false },
  craft_lane: { id: "craft_lane", label: "Lantern Walk", pos: [152, 998], stall: false },
};

// Undirected walkway edges (weights in approximate walking minutes)
export const MAP_EDGES = [
  ["gate", "waffles", 0.5],
  ["waffles", "sw_walk", 0.4],
  ["sw_walk", "sw_ring", 0.3],
  ["sw_ring", "w_ring", 0.3],
  ["w_ring", "nw_entry", 0.2],
  ["nw_entry", "pizza", 0.3],
  ["sw_ring", "s_ring", 0.3],
  ["s_ring", "se_ring", 0.3],
  ["se_ring", "photo", 0.2],
  ["se_ring", "e_ring", 0.2],
  ["e_ring", "ne_ring", 0.2],
  ["ne_ring", "cocoa", 0.2],
  ["e_ring", "e_lane", 0.3],
  ["e_lane", "bonfire", 0.4],
  ["photo", "craft_lane", 0.5],
  ["craft_lane", "crafts", 0.5],
];

function buildAdjacency() {
  const adj = {};
  for (const id of Object.keys(MAP_NODES)) adj[id] = [];
  for (const [a, b, w] of MAP_EDGES) {
    adj[a].push({ to: b, weight: w });
    adj[b].push({ to: a, weight: w });
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

// Shortest-path routing over the illustrated walkway graph (Dijkstra's algorithm)
export function dijkstraRoute(fromId, toId) {
  if (!MAP_NODES[fromId] || !MAP_NODES[toId]) {
    return { path: [], coords: [], minutes: 0 };
  }
  if (fromId === toId) {
    return { path: [fromId], coords: [MAP_NODES[fromId].pos], minutes: 0 };
  }

  const dist = {};
  const prev = {};
  const visited = new Set();
  for (const id of Object.keys(MAP_NODES)) {
    dist[id] = Infinity;
    prev[id] = null;
  }
  dist[fromId] = 0;

  while (visited.size < Object.keys(MAP_NODES).length) {
    let curr = null;
    let best = Infinity;
    for (const id of Object.keys(MAP_NODES)) {
      if (!visited.has(id) && dist[id] < best) {
        best = dist[id];
        curr = id;
      }
    }
    if (curr === null || curr === toId) break;
    visited.add(curr);
    for (const edge of ADJACENCY[curr]) {
      const alt = dist[curr] + edge.weight;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prev[edge.to] = curr;
      }
    }
  }

  if (dist[toId] === Infinity) {
    return { path: [], coords: [], minutes: 0 };
  }

  const path = [];
  let node = toId;
  while (node !== null) {
    path.unshift(node);
    node = prev[node];
  }
  return {
    path,
    coords: path.map((id) => MAP_NODES[id].pos),
    minutes: Math.max(1, Math.round(dist[toId])),
  };
}
