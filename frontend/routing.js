// Interactive Winter Carnival CRS.Simple map graph + Dijkstra shortest-path routing

export const MAP_WIDTH = 1200;
export const MAP_HEIGHT = 700;

export const MAP_NODES = {
  gate: { id: "gate", label: "Main Gate", pos: [615, 600], stall: false },
  plaza: { id: "plaza", label: "Ferris Plaza", pos: [390, 560], stall: false },
  west: { id: "west", label: "West Walk", pos: [365, 340], stall: false },
  east: { id: "east", label: "East Walk", pos: [365, 815], stall: false },
  pizza: { id: "pizza", label: "Pizza Palace", pos: [470, 250], stall: true },
  waffles: { id: "waffles", label: "Waffle House", pos: [260, 270], stall: true },
  cocoa: { id: "cocoa", label: "Hot Chocolate", pos: [255, 560], stall: true },
  photo: { id: "photo", label: "Photo Booth", pos: [505, 590], stall: true },
  bonfire: { id: "bonfire", label: "Bonfire Lounge", pos: [240, 895], stall: true },
  crafts: { id: "crafts", label: "Craft Corner", pos: [490, 910], stall: true },
};

// Undirected walkway graph with weights in walking minutes
export const MAP_EDGES = [
  ["gate", "photo", 1],
  ["gate", "pizza", 2],
  ["gate", "crafts", 2],
  ["photo", "plaza", 0.5],
  ["cocoa", "plaza", 0.5],
  ["cocoa", "photo", 1],
  ["pizza", "west", 1],
  ["waffles", "west", 1],
  ["west", "plaza", 1],
  ["pizza", "photo", 1],
  ["waffles", "cocoa", 1],
  ["plaza", "east", 1],
  ["east", "bonfire", 1],
  ["east", "crafts", 1],
  ["cocoa", "bonfire", 1],
  ["bonfire", "crafts", 1],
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
    minutes: Math.round(dist[toId] * 10) / 10,
  };
}
