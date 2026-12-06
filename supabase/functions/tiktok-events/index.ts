import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SECRET_KEYS");
const admin = createClient(SUPABASE_URL, SUPABASE_KEY!);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function requireAdmin(req: Request) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) throw new Error("Authentication required");
  const token = auth.slice(7);
  const userClient = createClient(
    SUPABASE_URL,
    Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "",
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) throw new Error("Authentication required");
  const { data: profile, error: pe } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (pe || profile?.role !== "admin") throw new Error("Admin access required");
  return user;
}
async function getCreds() {
  const { data, error } = await admin.rpc("get_tiktok_pixel_credentials_internal");
  if (error) throw new Error(error.message);
  if (!data?.pixel_id || !data?.access_token) throw new Error("TikTok Pixel credentials are not connected");
  return data as { pixel_id: string; access_token: string };
}
async function saveCreds(pixel_id: string, access_token: string) {
  const { error } = await admin.rpc("save_tiktok_pixel_credentials_internal", {
    p_pixel_id: pixel_id, p_access_token: access_token
  });
  if (error) throw new Error(error.message);
}
async function sha256(value: unknown) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
}
async function sendPurchase(orderId: string, body: Record<string, unknown>, req: Request) {
  const creds = await getCreds();
  const { data: order, error: oe } = await admin.from("orders").select("*").eq("id", orderId).maybeSingle();
  if (oe) throw new Error(oe.message);
  if (!order) throw new Error("Order not found");
  const { data: items, error: ie } = await admin.from("order_items")
    .select("product_id,product_name,quantity,unit_price,line_total").eq("order_id", orderId);
  if (ie) throw new Error(ie.message);
  const digits = String(order.phone || "").replace(/\D/g, "");
  const phoneE164 = digits ? (digits.startsWith("0") ? "+88" + digits : "+" + digits) : "";
  const phone = await sha256(phoneE164);
  const email = await sha256(order.email);
  const eventId = String(order.order_number || order.id);
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  const userAgent = req.headers.get("user-agent") || "";
  const pageUrl = String(body.page_url || SUPABASE_URL);
  const event = {
    event: "Purchase",
    event_time: Math.floor(new Date(order.created_at || Date.now()).getTime() / 1000),
    event_id: eventId,
    user: {
      ...(phone ? { phone } : {}),
      ...(email ? { email } : {}),
      ...(ip ? { ip } : {}),
      ...(userAgent ? { user_agent: userAgent } : {}),
      ...(body.ttclid ? { ttclid: String(body.ttclid) } : {}),
      ...(body.ttp ? { ttp: String(body.ttp) } : {})
    },
    properties: {
      currency: "BDT",
      value: Number(order.total || 0),
      content_type: "product",
      contents: (items || []).map(item => ({
        content_id: String(item.product_id || item.product_name || ""),
        content_name: String(item.product_name || ""),
        quantity: Number(item.quantity || 1),
        price: Number(item.unit_price || 0)
      }))
    },
    page: {
      url: pageUrl,
      ...(req.headers.get("referer") ? { referrer: req.headers.get("referer") } : {})
    }
  };
  const response = await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
    method: "POST",
    headers: { "Access-Token": creds.access_token, "Content-Type": "application/json" },
    body: JSON.stringify({ event_source: "web", event_source_id: creds.pixel_id, data: [event] })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || Number(result?.code) !== 0) {
    throw new Error(result?.message || result?.data?.message || `TikTok Events API HTTP ${response.status}`);
  }
  return { ok: true, event_id: eventId, code: result.code };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === "save") {
      await requireAdmin(req);
      const pixel_id = String(body.pixel_id || "").trim();
      const access_token = String(body.access_token || "").trim();
      if (!pixel_id || !access_token) return json({ error: "Pixel ID and Access Token are required" }, 400);
      if (pixel_id.length > 160 || access_token.length > 4096) return json({ error: "Invalid credential length" }, 400);
      await saveCreds(pixel_id, access_token);
      const verify = await getCreds();
      if (verify.pixel_id !== pixel_id) throw new Error("Credential verification failed");
      return json({ ok: true, connected: true, pixel_id });
    }
    if (body.action === "status") {
      await requireAdmin(req);
      try {
        const creds = await getCreds();
        return json({ ok: true, connected: true, pixel_id: creds.pixel_id });
      } catch {
        return json({ ok: true, connected: false, pixel_id: "" });
      }
    }
    if (body.action === "send_purchase") {
      const order_id = String(body.order_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(order_id)) return json({ error: "Valid order_id is required" }, 400);
      return json(await sendPurchase(order_id, body, req));
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("tiktok-events", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
});