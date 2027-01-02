import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL"), SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY"), SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const BASE_URLS = [
  "https://portal.packzy.com/api/v1"
];
const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const json = (d, s = 200)=>new Response(JSON.stringify(d), {
    status: s,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  });
async function requireAdmin(req) {
  const a = req.headers.get("Authorization");
  if (!a) throw new Error("Authentication required");
  const c = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: a
      }
    }
  });
  const { data: { user }, error } = await c.auth.getUser();
  if (error || !user) throw new Error("Invalid or expired login session");
  const { data: p, error: pe } = await adminClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (pe) throw new Error("Could not verify admin access");
  if (p?.role !== "admin") throw new Error("Admin access required");
  return user;
}
async function requestSteadfast(path, api_key, secret_key, init = {}) {
  let last = "";
  for (const base of BASE_URLS){
    try {
      const h = new Headers(init.headers || {});
      h.set("Api-Key", api_key);
      h.set("Secret-Key", secret_key);
      h.set("Content-Type", "application/json");
      h.set("Accept", "application/json");
      const r = await fetch(base + path, {
        ...init,
        headers: h
      });
      const raw = await r.text();
      let b;
      try {
        b = raw ? JSON.parse(raw) : null;
      } catch  {
        b = {
          raw
        };
      }
      if (r.ok) return {
        data: b,
        base
      };
      console.error("Steadfast upstream status", r.status, path.split("/")[1] || "");
      last = String(b?.message || b?.error || raw || "Steadfast API error") + " (HTTP " + r.status + ")";
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(last || "Steadfast API unavailable");
}
async function credentials() {
  const { data, error } = await adminClient.rpc("get_steadfast_credentials_internal");
  if (error) throw new Error("Courier credentials could not be loaded");
  if (!data?.api_key || !data?.secret_key) throw new Error("Steadfast API credentials are not connected");
  return {
    api_key: String(data.api_key).trim(),
    secret_key: String(data.secret_key).trim()
  };
}
function findStats(root) {
  const seen = new Set(), q = [
    root
  ];
  const num = (v)=>{
    if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v.replace(/,/g, "").replace(/%/g, "").trim());
      return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
  };
  const exact = (x)=>{
    const t = num(x?.total_parcels ?? x?.Total_parcels ?? x?.total_orders ?? x?.total_count ?? x?.total_delivery_attempts ?? x?.total_attempts);
    const d = num(x?.total_delivered ?? x?.total_delivered_orders ?? x?.delivered ?? x?.successful ?? x?.delivered_count);
    const c = num(x?.total_cancelled ?? x?.total_cancel ?? x?.cancelled ?? x?.cancelled_count ?? x?.returned ?? x?.total_returned);
    const r = num(x?.delivery_ratio ?? x?.success_ratio ?? x?.success_rate ?? x?.delivery_rate);
    const cr = num(x?.cancellation_ratio ?? x?.cancelled_ratio ?? x?.return_ratio);
    const ratio = x?.delivery_ratio !== undefined || x?.success_ratio !== undefined;
    if (t !== undefined || d !== undefined || c !== undefined || r !== undefined || cr !== undefined) return {
      t: t ?? 0,
      d: d ?? 0,
      c: c ?? 0,
      r,
      cr,
      volume: x?.volume_range !== undefined && x?.volume_range !== null ? String(x.volume_range) : (x?.volume_band ? String(x.volume_band) : null),
      reports: num(x?.total_reports ?? x?.total_fraud_reports) ?? null,
      ratio
    };
    return null;
  };
  for(let depth = 0; depth < 16 && q.length; depth++){
    const current = q.splice(0, q.length);
    for (const x of current){
      if (!x || typeof x !== "object" || seen.has(x)) continue;
      seen.add(x);
      const s = exact(x);
      if (s) return s;
      for (const v of Object.values(x))if (v && typeof v === "object") q.push(v);
    }
  }
  return null;
}
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return new Response("ok", {
    headers: corsHeaders
  });
  try {
    await requireAdmin(req);
    const body = await req.json().catch(()=>({}));
    const action = body?.action;
    if (action === "save") {
      const api_key = String(body.api_key || "").trim(), secret_key = String(body.secret_key || "").trim();
      if (!api_key || !secret_key) return json({
        error: "API Key এবং Secret Key দুটোই দিতে হবে"
      }, 400);
      let result;
      try {
        result = await requestSteadfast("/get_balance", api_key, secret_key);
      } catch (e) {
        return json({
          ok: false,
          connected: false,
          error: e instanceof Error ? e.message : String(e)
        }, 400);
      }
      const { error } = await adminClient.rpc("save_steadfast_credentials_internal", {
        p_api_key: api_key,
        p_secret_key: secret_key
      });
      if (error) return json({
        error: error.message || "Credential save failed"
      }, 400);
      return json({
        ok: true,
        connected: true,
        balance: result.data?.current_balance ?? null,
        message: "Steadfast credentials verified and saved"
      });
    }
    if (action === "test" || action === "status") {
      try {
        const c = await credentials(), r = await requestSteadfast("/get_balance", c.api_key, c.secret_key);
        return json({
          ok: true,
          connected: true,
          balance: r.data?.current_balance ?? null
        });
      } catch (e) {
        return json({
          ok: false,
          connected: false,
          error: e instanceof Error ? e.message : String(e)
        }, 400);
      }
    }
    if (action === "sync_order") {
      const orderId = String(body.order_id || "").trim();
      if (!orderId) return json({
        error: "order_id is required"
      }, 400);
      try {
        const c = await credentials();
        const { data: order, error: oe } = await adminClient.from("orders").select("*,order_items(*)").eq("id", orderId).maybeSingle();
        if (oe || !order) throw new Error("Order not found");
        if (order.courier_provider !== "steadfast") throw new Error("This order was not sent through Steadfast");
        const identifier = String(order.courier_tracking_code || order.order_number || "").trim();
        if (!identifier) throw new Error("Tracking code or invoice is missing");
        const paths = order.courier_tracking_code ? [
          "/status_by_trackingcode/" + encodeURIComponent(identifier),
          "/status_by_invoice/" + encodeURIComponent(String(order.order_number || ""))
        ] : [
          "/status_by_invoice/" + encodeURIComponent(identifier)
        ];
        let found = null;
        for (const path of paths){
          try {
            const r = await requestSteadfast(path, c.api_key, c.secret_key);
            const d = r.data?.data || r.data || {};
            const cons = d.consignment || d.order || d.data?.consignment || d.data?.order || d;
            const cid = cons?.consignment_id ?? cons?.consignmentId ?? cons?.id ?? d.consignment_id ?? d.consignmentId ?? d.data?.consignment_id ?? d.data?.consignmentId;
            const tr = cons?.tracking_code ?? cons?.trackingCode ?? d.tracking_code ?? d.trackingCode ?? d.data?.tracking_code ?? d.data?.trackingCode;
            if (cid) {
              found = {
                id: String(cid),
                tracking: tr ? String(tr) : String(order.courier_tracking_code || "")
              };
              break;
            }
          } catch  {}
        }
        if (!found) throw new Error("Steadfast API did not return the Consignment ID for this order");
        const { data: updated, error: ue } = await adminClient.from("orders").update({
          courier_consignment_id: found.id,
          courier_tracking_code: found.tracking || order.courier_tracking_code,
          courier_error: ""
        }).eq("id", orderId).select("*,order_items(*)").maybeSingle();
        if (ue) throw new Error("Consignment found but local order update failed: " + ue.message);
        return json({
          ok: true,
          order: updated
        });
      } catch (e) {
        return json({
          ok: false,
          error: e instanceof Error ? e.message : String(e)
        }, 400);
      }
    }
    if (action === "send_order") {
      const orderId = String(body.order_id || "").trim();
      if (!orderId) return json({
        error: "order_id is required"
      }, 400);
      try {
        const c = await credentials();
        const { data: order, error: oe } = await adminClient.from("orders").select("*,order_items(*)").eq("id", orderId).maybeSingle();
        if (oe) throw new Error("Order could not be loaded");
        if (!order) throw new Error("Order not found");
        if (order.courier_provider === "steadfast" && order.courier_consignment_id) return json({
          ok: true,
          already_sent: true,
          order
        });
        const phone = String(order.phone || "").replace(/\D/g, "");
        if (!/^01[3-9]\d{8}$/.test(phone)) throw new Error("Customer phone must be a valid 11-digit Bangladesh number");
        if (!String(order.customer_name || "").trim() || !String(order.address || "").trim()) throw new Error("Customer name and full address are required");
        const items = Array.isArray(order.order_items) ? order.order_items : [];
        const description = items.map((i)=>String(i.product_name || "Product") + " x" + Number(i.quantity || 0)).join(", ");
        const payload = {
          invoice: String(order.order_number || order.id),
          recipient_name: String(order.customer_name).trim(),
          recipient_phone: phone,
          recipient_address: String(order.address).trim(),
          cod_amount: Number(order.total || 0),
          note: String(order.note || ""),
          item_description: description.slice(0, 1000)
        };
        const r = await requestSteadfast("/create_order", c.api_key, c.secret_key, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        const d = r.data?.data || r.data || {};
        const consignment = String(d.consignment_id ?? d.consignmentId ?? d.parcel_id ?? d.parcelId ?? d.consignment?.consignment_id ?? d.consignment?.id ?? d.order?.consignment_id ?? d.data?.consignment_id ?? d.data?.consignment?.consignment_id ?? d.data?.consignment?.id ?? "");
        const tracking = String(d.tracking_code ?? d.trackingCode ?? d.tracking_number ?? d.trackingNumber ?? d.consignment?.tracking_code ?? d.consignment?.trackingCode ?? d.order?.tracking_code ?? d.order?.trackingCode ?? d.data?.tracking_code ?? d.data?.trackingCode ?? d.data?.consignment?.tracking_code ?? d.data?.consignment?.trackingCode ?? "");
        const trackingLink = String(d.tracking_url ?? d.trackingUrl ?? d.tracking_link ?? d.trackingLink ?? d.consignment?.tracking_url ?? d.consignment?.trackingUrl ?? d.order?.tracking_url ?? d.order?.trackingUrl ?? d.data?.tracking_url ?? d.data?.trackingUrl ?? "");
        if (!consignment && !tracking && d.status === false) throw new Error(String(d.message || d.error || "Steadfast rejected the order"));
        const update = {
          courier_provider: "steadfast",
          courier_status: String(d.status ?? "pending"),
          courier_consignment_id: consignment,
          courier_tracking_code: tracking,
          courier_error: "",
          courier_sent_at: new Date().toISOString()
        };
        const { data: updated, error: ue } = await adminClient.from("orders").update(update).eq("id", orderId).select("*,order_items(*)").maybeSingle();
        if (ue) throw new Error("Courier sent but local order update failed: " + ue.message);
        return json({
          ok: true,
          order: updated,
          courier: d,
          source: r.base
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await adminClient.from("orders").update({
          courier_error: msg
        }).eq("id", String(body.order_id || ""));
        return json({
          ok: false,
          error: msg
        }, 400);
      }
    }
    if (action === "fraud_check") {
      const phone = String(body.phone || "").replace(/\D/g, "");
      if (!/^01[3-9]\d{8}$/.test(phone)) return json({
        error: "Customer phone must be a valid 11-digit Bangladesh number"
      }, 400);
      const now = Date.now();
      const { data: cached } = await adminClient.from("steadfast_fraud_cache").select("*").eq("phone", phone).maybeSingle();
      const checkedAt = cached?.checked_at ? new Date(cached.checked_at).getTime() : 0;
      const cacheFresh = checkedAt > 0 && now - checkedAt < 24 * 60 * 60 * 1000;
      const retryAt = cached?.retry_after ? new Date(cached.retry_after).getTime() : 0;
      const cachedPayload = (stale = false)=>({
          ok: true,
          phone,
          total: Number(cached.total || 0),
          delivered: Number(cached.delivered || 0),
          cancelled: Number(cached.cancelled || 0),
          success_rate: Number(cached.success_rate || 0),
          cancelled_rate: cached.cancelled_rate === null || cached.cancelled_rate === undefined ? null : Number(cached.cancelled_rate),
          parcel_volume: cached.parcel_volume ?? null,
          total_reports: cached.total_reports === null || cached.total_reports === undefined ? null : Number(cached.total_reports),
          cached: true,
          stale,
          checked_at: cached.checked_at
        });
      if (cacheFresh && cached.cancelled_rate !== null && cached.cancelled_rate !== undefined) return json(cachedPayload(false));
      if (retryAt > now) {
        if (checkedAt > 0) return json(cachedPayload(true));
        return json({
          ok: false,
          error: cached?.last_error || "Steadfast search limit reached. Try again later.",
          rate_limited: true,
          retry_after: cached.retry_after
        }, 200);
      }
      try {
        const c = await credentials();
        const r = await requestSteadfast("/fraud_check/score/" + encodeURIComponent(phone), c.api_key, c.secret_key);
        const s = findStats(r.data);
        if (!s) throw new Error("Steadfast returned no fraud statistics");
        const total = Number(s.t || 0), delivered = Number(s.d || 0), cancelled = Number(s.c || 0);
        let rate = Number(s.r);
        if (!Number.isFinite(rate)) rate = total > 0 ? delivered / total * 100 : 0;
        else if (rate > 0 && rate <= 1 && (s.ratio || total > 1 || total === 0)) rate *= 100;
        const stats = {
          ok: true,
          phone,
          total,
          delivered,
          cancelled,
          success_rate: Number(rate.toFixed(2)),
          cancelled_rate: s.cr === undefined || s.cr === null ? null : Number(Number(s.cr).toFixed(2)),
          parcel_volume: s.volume ?? null,
          total_reports: s.reports ?? null,
          source: r.base,
          cached: false
        };
        const { error: cacheError } = await adminClient.from("steadfast_fraud_cache").upsert({
          phone,
          total,
          delivered,
          cancelled,
          success_rate: stats.success_rate,
          cancelled_rate: stats.cancelled_rate,
          parcel_volume: stats.parcel_volume,
          total_reports: stats.total_reports,
          checked_at: new Date().toISOString(),
          last_error: null,
          retry_after: null,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "phone"
        });
        if (cacheError) console.error("Could not cache Steadfast fraud check:", cacheError.message);
        return json(stats);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        const limited = /rate.?limit|maximum allowed searches|maximum.*search|too many requests|http 429|429/i.test(message);
        if (limited) {
          const retryAfter = new Date(now + 6 * 60 * 60 * 1000).toISOString();
          await adminClient.from("steadfast_fraud_cache").upsert({
            phone,
            total: Number(cached?.total || 0),
            delivered: Number(cached?.delivered || 0),
            cancelled: Number(cached?.cancelled || 0),
            success_rate: Number(cached?.success_rate || 0),
            checked_at: cached?.checked_at || null,
            last_error: message,
            retry_after: retryAfter,
            updated_at: new Date().toISOString()
          }, {
            onConflict: "phone"
          });
          if (checkedAt > 0) return json(cachedPayload(true));
          return json({
            ok: false,
            error: "Steadfast-এর search limit শেষ হয়েছে। একই নম্বরে বারবার request পাঠানো বন্ধ রাখা হয়েছে; পরে আবার চেষ্টা করুন।",
            rate_limited: true,
            retry_after: retryAfter
          }, 200);
        }
        return json({
          ok: false,
          error: message
        }, 200);
      }
    }
    return json({
      error: "Unknown action"
    }, 400);
  } catch (e) {
    return json({
      error: e instanceof Error ? e.message : String(e)
    }, 401);
  }
});
