const env = import.meta.env;
export const mode = env.VITE_MODE || "demo",
  demo = mode === "demo" || mode === "sam";
export const origin = new URL(env.VITE_PUBLIC_ORIGIN || location.origin).origin;
const base =
  env.VITE_API_URL || (mode === "aws" ? "" : "http://127.0.0.1:8787");
let pending;
const storage = "guest:" + base;
export async function api(path, method = "GET", body, scope = "guest") {
  if (!base) throw Error("Configure VITE_API_URL");
  if (scope === "guest" && !localStorage[storage]) {
    pending ??= api("/sessions/guest", "POST", {}, "none")
      .then((r) => (localStorage[storage] = r.token))
      .finally(() => (pending = null));
    await pending;
  }
  const headers = { "Content-Type": "application/json" };
  if (method !== "GET") headers["Idempotency-Key"] = crypto.randomUUID();
  if (scope === "guest")
    headers.Authorization = "Guest " + localStorage[storage];
  if (scope === "staff") headers.Authorization = sessionStorage.staff || "";
  let res;
  try {
    res = await fetch(base + path, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(7500),
    });
  } catch {
    throw Error("Offline or API unreachable. Check your connection.");
  }
  if (res.status === 401 && scope === "guest") delete localStorage[storage];
  if (res.status === 429)
    throw Error("429 · Too many requests. Slowing down briefly.");
  if (!res.ok)
    throw Error(
      res.status +
        " · " +
        ((await res.json().catch(() => ({}))).error || "Request failed"),
    );
  return res.json();
}
export async function login(name, password) {
  if (demo) {
    const r = await api("/sessions/demo", "POST", { name, password }, "none");
    sessionStorage.staff = "Guest " + r.token;
    return r.role;
  }
  delete sessionStorage.staff;
  let r;
  try {
    r = await fetch(
      "https://cognito-idp." + env.VITE_REGION + ".amazonaws.com/",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-amz-json-1.1",
          "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
        },
        body: JSON.stringify({
          AuthFlow: "USER_PASSWORD_AUTH",
          ClientId: env.VITE_CLIENT,
          AuthParameters: { USERNAME: name, PASSWORD: password },
        }),
        signal: AbortSignal.timeout(7500),
      },
    );
  } catch {
    throw Error("Unable to reach sign-in service. Check your connection.");
  }
  const payload = await r.json().catch(() => ({}));
  const token = payload.AuthenticationResult?.AccessToken;
  if (!r.ok || !token)
    throw Error(
      payload.message ||
        "Sign-in failed. Check credentials and first-time setup.",
    );
  sessionStorage.staff = "Bearer " + token;
  try {
    return (await api("/vendor/me", "GET", undefined, "staff")).stall;
  } catch {
    await api("/admin/analytics", "GET", undefined, "staff");
    return "admin";
  }
}
