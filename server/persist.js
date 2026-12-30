import crypto from 'node:crypto';

function cleanEnv(val) {
  return String(val || '').trim().replace(/^["']|["']$/g, '').trim();
}

export function getPersistenceConfig() {
  const url = cleanEnv(process.env.SUPABASE_URL || 'https://twypwpbytskhbpexsiju.supabase.co').replace(/\/+$/, '');
  const key = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const cfToken = cleanEnv(process.env.CF_ANALYTICS_TOKEN || process.env.CLOUDFLARE_ANALYTICS_TOKEN);
  const enabled = Boolean(url && key);
  return { enabled, mode: enabled ? 'SUPABASE_CLOUD_SYNC' : 'EPHEMERAL_SQLITE', supabaseUrl: url, supabaseKey: key, cloudflareEnabled: Boolean(cfToken), cfToken };
}

function supabaseHeaders(key) {
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' };
}

export function syncEventToCloud(appName, row) {
  const cfg = getPersistenceConfig();
  if (!cfg.enabled) return;
  const createdAt = row.createdAt || new Date().toISOString();
  const eventUid = crypto.createHash('sha256').update(`${appName}|${row.sessionId}|${row.eventType}|${row.path}|${createdAt}`).digest('hex').slice(0, 32);
  fetch(`${cfg.supabaseUrl}/rest/v1/app_analytics_events`, {
    method: 'POST', headers: supabaseHeaders(cfg.supabaseKey), signal: AbortSignal.timeout(6000),
    body: JSON.stringify({ event_uid: eventUid, app_name: appName, session_id: row.sessionId || 'anon', event_type: row.eventType || 'PAGE_HIT', path: row.path || '/', source: row.source || 'direct', meta_json: typeof row.meta === 'string' ? row.meta : JSON.stringify(row.meta || {}), created_at: createdAt }),
  }).catch(() => {});
}

export function syncPaymentToCloud(appName, payment) {
  const cfg = getPersistenceConfig();
  if (!cfg.enabled) return;
  fetch(`${cfg.supabaseUrl}/rest/v1/app_payments`, {
    method: 'POST', headers: supabaseHeaders(cfg.supabaseKey), signal: AbortSignal.timeout(6000),
    body: JSON.stringify({ id: payment.id, app_name: appName, session_id: payment.sessionId || 'anon', entity_id: payment.entityId || payment.itemId || '', provider: payment.provider || 'SANDBOX', amount: Number(payment.amount) || 0, currency: payment.currency || 'INR', status: payment.status || 'PAID', order_ref: payment.orderRef || payment.id, created_at: payment.createdAt || new Date().toISOString() }),
  }).catch(() => {});
}

export async function hydrateFromCloud(appName, db, itemColumnName = 'pack_id') {
  const cfg = getPersistenceConfig();
  if (!cfg.enabled) return { hydratedEvents: 0, hydratedPayments: 0 };
  try {
    const headers = { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, Accept: 'application/json' };
    const [evRes, payRes] = await Promise.all([
      fetch(`${cfg.supabaseUrl}/rest/v1/app_analytics_events?app_name=eq.${encodeURIComponent(appName)}&order=created_at.desc&limit=2000`, { headers }),
      fetch(`${cfg.supabaseUrl}/rest/v1/app_payments?app_name=eq.${encodeURIComponent(appName)}&order=created_at.desc&limit=500`, { headers }),
    ]);
    let hydratedEvents = 0, hydratedPayments = 0;
    if (evRes.ok) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO analytics_events (session_id, event_type, path, source, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
      for (const r of await evRes.json()) { stmt.run(r.session_id || 'anon', r.event_type || 'PAGE_HIT', r.path || '/', r.source || 'direct', r.meta_json || '{}', r.created_at || new Date().toISOString()); hydratedEvents++; }
    }
    if (payRes.ok) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO payments (id, session_id, ${itemColumnName}, provider, amount, currency, status, order_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const r of await payRes.json()) { stmt.run(r.id, r.session_id || 'anon', r.entity_id || '', r.provider || 'SANDBOX', Number(r.amount) || 0, r.currency || 'INR', r.status || 'PAID', r.order_ref || '', r.created_at || new Date().toISOString()); hydratedPayments++; }
    }
    return { hydratedEvents, hydratedPayments };
  } catch { return { hydratedEvents: 0, hydratedPayments: 0 }; }
}

export function injectCloudflareBeacon(html) {
  const cfg = getPersistenceConfig();
  if (!cfg.cloudflareEnabled) return html;
  const beacon = `<script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "${cfg.cfToken}"}'></script>`;
  return html.includes('</head>') ? html.replace('</head>', `${beacon}\n</head>`) : `${html}\n${beacon}`;
}
