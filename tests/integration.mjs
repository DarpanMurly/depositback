import assert from 'node:assert/strict';

const BASE = 'http://127.0.0.1:5190';
let cookieA = '';
let cookieB = '';
let passed = 0;

async function req(p, opts = {}, useB = false) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const ck = useB ? cookieB : cookieA;
  if (ck) headers.Cookie = ck;
  const res = await fetch(`${BASE}${p}`, { ...opts, headers });
  const sc = res.headers.get('set-cookie');
  if (sc) {
    if (useB) cookieB = sc.split(';')[0];
    else cookieA = sc.split(';')[0];
  }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}

function ok(cond, msg) {
  assert.ok(cond, msg);
  passed++;
  console.log(`  [PASS ${passed}/15] ${msg}`);
}

console.log('Running 15 Deep Integration Tests for DepositBack...');

// 1. Health & capabilities
const h = await req('/api/health');
ok(h.status === 200 && h.json?.ok && h.json?.paypalReady === true && h.json?.dodoReady === true, 'Health endpoint returns ok + paypalReady + dodoReady');

// 2. Meta & 3 sample cases
const m = await req('/api/meta');
const samples = m.json?.sampleClaims || m.json?.sampleCases || [];
ok(m.status === 200 && samples.length === 3, 'Meta returns 3 realistic demo scenarios');

// 3. Demo 1 check
const d1 = await req('/api/check', { method: 'POST', body: JSON.stringify({ demoId: samples[0].id }) });
ok(d1.status === 200 && d1.json?.strengthScore >= 70 && d1.json?.rights?.length >= 2, 'Demo #1 statutory audit computes recovery & rights');

// 4. Demo 2 check
const d2 = await req('/api/check', { method: 'POST', body: JSON.stringify({ demoId: samples[1].id }) });
ok(d2.status === 200 && d2.json?.id && d2.json?.estimatedCashText, 'Demo #2 statutory audit succeeds');

// 5. Demo 3 check
const d3 = await req('/api/check', { method: 'POST', body: JSON.stringify({ demoId: samples[2].id }) });
ok(d3.status === 200 && d3.json?.id && d3.json?.grade, 'Demo #3 statutory audit succeeds');

// 6. Custom audit
const custom = await req('/api/check', { method: 'POST', body: JSON.stringify({ regime: 'INDIA_MTA', landlordName: 'Koramangala Property Owner', cityState: 'Bengaluru, Karnataka', daysSinceMoveOut: 28, withheldAmount: 150000, fakePaintingDeducted: true }) });
ok(custom.status === 200 && custom.json?.totalCash > 0, 'Custom statutory audit computes positive recovery');

// 7. Free quick notice
const qn = await req('/api/quick-notice', { method: 'POST', body: JSON.stringify({ regime: 'INDIA_MTA' }) });
ok(qn.status === 200 && Boolean(qn.json?.portalUrl) && Boolean(qn.json?.quickNotice || qn.json?.quickEmail), 'Free quick notice & portal URL generated');

// 8. Pack creation + redaction
const pk = await req('/api/packs', { method: 'POST', body: JSON.stringify({ jurisdiction: 'IN', tier: 'SOLO', targetName: 'Test Counterparty', refCode: 'REF-101', claimantName: 'Test Claimant', incidentDate: '2026-12-20', regime: 'INDIA_MTA', claimAmountText: '₹25,000' }) });
ok(pk.status === 200 && pk.json?.id && pk.json?.unlocked === false && pk.json?.pack?.documents?.length === 5 && pk.json.pack.documents[0].content.includes('Unlock Complete'), '5-asset pack created in redacted preview mode');

// 9. Status update valid
const stOk = await req(`/api/packs/${pk.json.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'DEMAND_SENT' }) });
ok(stOk.status === 200 && stOk.json?.status === 'DEMAND_SENT', 'Pack status lifecycle update succeeds');

// 10. Status update invalid rejected
const stBad = await req(`/api/packs/${pk.json.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'HACKED' }) });
ok(stBad.status === 400, 'Invalid pack status rejected with 400');

// 11. Payment order + verify + full unlock
const ord = await req('/api/payments/create-order', { method: 'POST', body: JSON.stringify({ packId: pk.json.id }) });
const ver = await req('/api/payments/verify', { method: 'POST', body: JSON.stringify({ packId: pk.json.id, orderId: ord.json?.orderId, provider: 'SANDBOX' }) });
ok(ord.status === 200 && ver.status === 200 && ver.json?.pack?.unlocked === true && !ver.json.pack.documents?.[0]?.content?.includes('Unlock Complete') && !ver.json.pack.pack.documents[0].content.includes('Unlock Complete'), 'Payment verification unlocks full unredacted 5-asset pack');

// 12. Per-user session isolation
const iso = await req('/api/dashboard', {}, true);
ok(iso.status === 200 && iso.json?.packs?.length === 0 && iso.json?.checks?.length === 0, 'Separate browser session B sees zero records from session A');

// 13. Admin auth lock (403 without secret, 200 with secret)
const admFail = await req('/api/admin/stats');
const admOk = await req('/api/admin/stats', { headers: { Authorization: 'Bearer local-dev-admin' } });
ok(admFail.status === 403 && admOk.status === 200 && admOk.json?.funnel?.unlockedPacks >= 1, 'Admin stats locked by ADMIN_SECRET (403/200)');

// 14. SSR Guide #1
const g1 = await req('/guides/landlord-not-returning-security-deposit-india-legal-notice');
ok(g1.status === 200 && g1.text.includes('FAQPage') && g1.text.includes('og-card.jpg'), 'SSR SEO Guide #1 renders valid HTML + FAQPage JSON-LD');

// 15. SSR Guide #2
const g2 = await req('/guides/security-deposit-deadline-treble-damages-by-state-us');
ok(g2.status === 200 && g2.text.includes('FAQPage') && g2.text.includes('canonical'), 'SSR SEO Guide #2 renders valid HTML + canonical link');

console.log(`ALL ${passed}/15 TESTS PASSED FOR DepositBack!`);
