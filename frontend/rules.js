export function parseQR(value, origin, stalls) {
  try {
    const u = new URL(value);
    if (
      u.origin === origin &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      stalls.some((s) => u.pathname === "/stall/" + s.id)
    )
      return u.pathname;
  } catch {
    /* unreadable */
  }
  return null;
}

export function warmState(warm, ticket, fresh) {
  if (!fresh) return "CONNECTION_STALE";
  if (!ticket) return null;
  if (ticket.state === "SERVING") return "SERVING";
  if (
    ticket.state === "GRACE" ||
    ticket.state === "CALLED" ||
    (!ticket.paused && (ticket.eta <= 2 || (ticket.ahead === 0 && ticket.eta <= 3)))
  )
    return "RETURN_NOW";
  if (warm?.state) return warm.state;
  return warm?.plan ? "INDOOR_BREAK" : "STAY_NEARBY";
}

export function advice(ticket, plan, fresh, warm) {
  const st = warmState(warm, ticket, fresh);
  if (st === "CONNECTION_STALE") return "Stay nearby · refresh for updates";
  if (st === "SERVING") return "In service";
  if (st === "RETURN_NOW") return "Return now";
  if (st === "INDOOR_BREAK" || plan) return "You can step away";
  return "Stay nearby";
}

export function pollIntervalMs(path, ticket) {
  if (path === "/vendor" || path === "/admin") return 8000;
  if (!ticket) return 16000;
  if (ticket.state === "CALLED" || ticket.state === "GRACE") return 2500;
  if (ticket.state === "SERVING") return 5000;
  if (!ticket.paused && (ticket.eta <= 5 || ticket.ahead <= 1)) return 4000;
  if (!ticket.paused && ticket.eta > 10) return 12000;
  return 8000;
}

export function staleThresholdMs(intervalMs) {
  return Math.max(20000, intervalMs * 2 + 4000);
}

export function withJitter(ms, rand = Math.random()) {
  const factor = 0.9 + rand * 0.2;
  return Math.round(ms * factor);
}
