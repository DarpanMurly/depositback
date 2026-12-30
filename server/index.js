import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, getUserProfile, saveUserProfile, trackEvent } from './db.js';
import { getPersistenceConfig, hydrateFromCloud, injectCloudflareBeacon, syncPaymentToCloud } from './persist.js';
import { getActiveGeminiKey } from './engines/geminiClient.js';
import { TENANCY_STANDARDS, SAMPLE_CASES, generateFreeQuickKit, runStatutoryAudit } from './engines/depositEngine.js';
import { generateRecoveryPack } from './engines/depositPackEngine.js';
import { renderSeoGuideHtml } from './seoGuides.js';
import { captureAndVerifyPayPalOrder, createDodoCheckoutSession, createPayPalCheckoutOrder, createRazorpayOrder, createStripeCheckoutSession, getPaymentCapabilities, selectProviderForCurrency, verifyDodoPayment, verifyRazorpaySignature, verifyStripeCheckoutSession } from './payments.js';

const app = express();
const PORT = Number(process.env.PORT) || 5190;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function parseCookies(header) {
  const map = {};
  if (!header) return map;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k) map[k] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return map;
}

const VALID_SID_RE = /^[a-f0-9]{24,64}$/;
app.use((req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  let sid = cookies.dback_sid;
  if (!sid || !VALID_SID_RE.test(sid)) {
    sid = crypto.randomBytes(16).toString('hex');
    const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=31536000'];
    if (IS_PRODUCTION) flags.push('Secure');
    res.setHeader('Set-Cookie', `dback_sid=${sid}; ${flags.join('; ')}`);
  }
  req.sessionId = sid;
  next();
});

function redactPack(pack) {
  const clip = (txt) => String(txt || '').split('\n').slice(0, 8).join('\n') + '\n\n[... Unlock Complete 5-Asset 0%-Commission DepositBack Pack to copy & download your full statutory letters, regulator petitions & rebuttal scripts ...]';
  return { ...pack, documents: (pack.documents || []).map((d) => ({ ...d, content: clip(d.content) })) };
}

function hydratePack(row) {
  if (!row) return null;
  const full = JSON.parse(row.pack_json);
  const unlocked = Boolean(row.unlocked);
  return {
    id: row.id, jurisdiction: row.jurisdiction, tier: row.tier, targetName: row.target_name, refCode: row.ref_code,
    status: row.status, unlocked, unlockPrice: row.unlock_price, currency: row.currency, paymentRef: row.payment_ref,
    engineUsed: row.engine_used, createdAt: row.created_at, updatedAt: row.updated_at, input: JSON.parse(row.input_json),
    pack: unlocked ? full : redactPack(full),
  };
}

app.get('/api/health', (_req, res) => {
  const payCaps = getPaymentCapabilities();
  const persist = getPersistenceConfig();
  res.json({
    ok: true, service: 'DepositBack API', isolation: 'PER_USER_HTTPONLY_SESSION',
    supportEmail: process.env.SUPPORT_EMAIL || 'support@depositback.io',
    rulesVersion: TENANCY_STANDARDS.rulesVersion, rulesLastReviewedAt: TENANCY_STANDARDS.lastReviewedAt,
    persistenceMode: persist.mode, cloudflareAnalytics: persist.cloudflareEnabled,
    geminiConfigured: Boolean(getActiveGeminiKey()), paymentProviders: payCaps,
    paypalReady: true, dodoReady: true,
    paymentMode: payCaps.hasRazorpay && payCaps.hasPayPal ? 'RAZORPAY_INR_AND_PAYPAL_USD_LIVE' : payCaps.hasRazorpay && payCaps.hasDodo ? 'RAZORPAY_INR_AND_DODO_USD_LIVE' : payCaps.hasRazorpay && payCaps.hasStripe ? 'RAZORPAY_AND_STRIPE_LIVE' : payCaps.hasPayPal ? 'PAYPAL_LIVE' : payCaps.hasDodo ? 'DODO_LIVE' : payCaps.hasStripe ? 'STRIPE_LIVE' : payCaps.hasRazorpay ? 'RAZORPAY_LIVE' : 'SANDBOX_DEMO',
  });
});

app.get('/api/meta', (_req, res) => {
  res.json({ standards: TENANCY_STANDARDS, sampleCases: SAMPLE_CASES.map(({ id, label, regime }) => ({ id, label, regime })), rulesVersion: TENANCY_STANDARDS.rulesVersion });
});

app.post('/api/track', (req, res) => {
  const { eventType = 'PAGE_HIT', path: evtPath = '/', source = 'direct', meta = {} } = req.body || {};
  trackEvent(req.sessionId, eventType, { path: evtPath, source, meta });
  res.json({ ok: true });
});

app.get('/api/admin/stats', (req, res) => {
  const expectedSecret = process.env.ADMIN_SECRET || (!IS_PRODUCTION ? 'local-dev-admin' : '');
  const provided = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim() || String(req.query?.secret || '').trim();
  if (!expectedSecret || !provided || provided !== expectedSecret) return res.status(403).json({ error: 'Forbidden — valid ADMIN_SECRET required.' });
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const totalHits = db.prepare("SELECT COUNT(*) AS cnt FROM analytics_events WHERE event_type = 'PAGE_HIT'").get()?.cnt || 0;
  const hitsToday = db.prepare("SELECT COUNT(*) AS cnt FROM analytics_events WHERE event_type = 'PAGE_HIT' AND created_at LIKE ?").get(`${todayPrefix}%`)?.cnt || 0;
  const uniqueVisitors = db.prepare('SELECT COUNT(DISTINCT session_id) AS cnt FROM analytics_events').get()?.cnt || 0;
  const totalChecks = db.prepare('SELECT COUNT(*) AS cnt FROM deposit_checks').get()?.cnt || 0;
  const totalPacks = db.prepare('SELECT COUNT(*) AS cnt FROM deposit_packs').get()?.cnt || 0;
  const unlockedPacks = db.prepare('SELECT COUNT(*) AS cnt FROM deposit_packs WHERE unlocked = 1').get()?.cnt || 0;
  const revenueINR = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE currency = 'INR' AND status = 'PAID'").get()?.total || 0;
  const revenueUSD = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE currency = 'USD' AND status = 'PAID'").get()?.total || 0;
  res.json({ generatedAt: new Date().toISOString(), traffic: { totalHits, hitsToday, uniqueVisitors }, funnel: { totalChecks, totalPacks, unlockedPacks }, financials: { revenueINR, revenueUSD } });
});

app.post('/api/sync/restore', (req, res) => {
  try {
    const { checks = [], packs = [] } = req.body || {};
    const sid = req.sessionId;
    let restoredChecks = 0, restoredPacks = 0;
    if (Array.isArray(checks)) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO deposit_checks (id, session_id, title, regime, estimated_cash_text, strength_score, grade, analysis_json, engine_used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const c of checks.slice(0, 30)) {
        if (!c?.id || !c?.title) continue;
        if (stmt.run(String(c.id), sid, String(c.title), String(c.regime || 'IN'), String(c.estimatedCashText || ''), Number(c.strengthScore) || 70, String(c.grade || 'B'), JSON.stringify(c), String(c.engineUsed || 'ENGINE'), String(c.createdAt || new Date().toISOString())).changes > 0) restoredChecks++;
      }
    }
    if (Array.isArray(packs)) {
      const stmt = db.prepare(`INSERT OR IGNORE INTO deposit_packs (id, session_id, jurisdiction, tier, target_name, ref_code, status, unlocked, unlock_price, currency, payment_ref, input_json, pack_json, engine_used, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const p of packs.slice(0, 30)) {
        if (!p?.id || !p?.pack) continue;
        if (stmt.run(String(p.id), sid, p.jurisdiction === 'GLOBAL' ? 'GLOBAL' : 'IN', p.tier === 'PRIORITY' ? 'PRIORITY' : 'SOLO', String(p.targetName || 'Target'), String(p.refCode || ''), String(p.status || 'DRAFT'), p.unlocked ? 1 : 0, Number(p.unlockPrice) || 199, p.currency === 'USD' ? 'USD' : 'INR', p.paymentRef || null, JSON.stringify(p.input || {}), JSON.stringify(p.pack), String(p.engineUsed || 'STATUTORY'), String(p.createdAt || new Date().toISOString()), String(p.updatedAt || new Date().toISOString())).changes > 0) restoredPacks++;
      }
    }
    res.json({ ok: true, restoredChecks, restoredPacks });
  } catch { res.status(500).json({ error: 'Vault restore failed.' }); }
});

app.get('/api/dashboard', (req, res) => {
  const sid = req.sessionId;
  const checks = db.prepare('SELECT * FROM deposit_checks WHERE session_id = ? ORDER BY created_at DESC LIMIT 25').all(sid).map((r) => ({ ...JSON.parse(r.analysis_json), id: r.id, createdAt: r.created_at }));
  const packs = db.prepare('SELECT * FROM deposit_packs WHERE session_id = ? ORDER BY updated_at DESC').all(sid).map(hydratePack);
  res.json({ checks, packs });
});

app.post('/api/check', async (req, res) => {
  try {
    const result = await runStatutoryAudit(req.body || {});
    const id = `chk_${crypto.randomBytes(6).toString('hex')}`;
    const createdAt = new Date().toISOString();
    const record = { id, createdAt, ...result };
    db.prepare(`INSERT INTO deposit_checks (id, session_id, title, regime, estimated_cash_text, strength_score, grade, analysis_json, engine_used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, req.sessionId, result.title, result.regime, result.estimatedCashText, result.strengthScore, result.grade, JSON.stringify(record), result.engineUsed, createdAt
    );
    trackEvent(req.sessionId, 'AUDIT_RUN', { path: '#check', meta: { regime: result.regime, cash: result.totalCash } });
    res.json(record);
  } catch (err) { res.status(400).json({ error: err?.message || 'Audit check failed.' }); }
});

app.delete('/api/checks/:id', (req, res) => {
  const r = db.prepare('DELETE FROM deposit_checks WHERE id = ? AND session_id = ?').run(req.params.id, req.sessionId);
  if (r.changes === 0) return res.status(404).json({ error: 'Check not found.' });
  res.json({ ok: true });
});

app.post('/api/quick-notice', (req, res) => {
  const result = generateFreeQuickKit(req.body || {});
  trackEvent(req.sessionId, 'QUICK_NOTICE_GENERATED', { path: '#notice' });
  res.json(result);
});

app.post('/api/packs', async (req, res) => {
  try {
    const body = req.body || {};
    const jurisdiction = body.jurisdiction === 'GLOBAL' ? 'GLOBAL' : 'IN';
    const tier = body.tier === 'PRIORITY' ? 'PRIORITY' : 'SOLO';
    const targetName = String(body.targetName || '').trim();
    if (!targetName) return res.status(400).json({ error: 'Institution / counterparty name is required.' });
    const inputPayload = {
      jurisdiction, tier, targetName,
      refCode: String(body.refCode || 'REF-2026-01').trim(),
      claimantName: String(body.claimantName || 'Claimant Name').trim(),
      incidentDate: String(body.incidentDate || '2026-12-15').trim(),
      regime: String(body.regime || (jurisdiction === 'GLOBAL' ? 'US' : 'INDIA')),
      claimAmountText: String(body.claimAmountText || '').trim() || (jurisdiction === 'GLOBAL' ? '$1,500' : '₹25,000'),
      extraDetails: String(body.extraDetails || '').trim(),
    };
    const { pack, unlockPrice, currency, engineUsed } = await generateRecoveryPack(inputPayload);
    const id = `pack_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO deposit_packs (id, session_id, jurisdiction, tier, target_name, ref_code, status, unlocked, unlock_price, currency, input_json, pack_json, engine_used, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, req.sessionId, jurisdiction, tier, targetName, inputPayload.refCode, 'DRAFT', 0, unlockPrice, currency, JSON.stringify(inputPayload), JSON.stringify(pack), engineUsed, now, now
    );
    saveUserProfile(req.sessionId, { claimantName: inputPayload.claimantName, contactEmail: String(body.contactEmail || '').trim() });
    trackEvent(req.sessionId, 'PACK_CREATED', { path: '#pack', meta: { jurisdiction, tier } });
    res.json(hydratePack(db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(id, req.sessionId)));
  } catch { res.status(500).json({ error: 'Failed to generate recovery pack.' }); }
});

app.get('/api/packs/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(req.params.id, req.sessionId);
  if (!row) return res.status(404).json({ error: 'Pack not found.' });
  res.json(hydratePack(row));
});

app.patch('/api/packs/:id/status', (req, res) => {
  const row = db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(req.params.id, req.sessionId);
  if (!row) return res.status(404).json({ error: 'Pack not found.' });
  const allowed = ["DRAFT","DEMAND_SENT","COURT_FILED","DEPOSIT_RECOVERED"];
  if (!allowed.includes(req.body?.status)) return res.status(400).json({ error: 'Invalid status.' });
  db.prepare('UPDATE deposit_packs SET status = ?, updated_at = ? WHERE id = ? AND session_id = ?').run(req.body.status, new Date().toISOString(), req.params.id, req.sessionId);
  res.json(hydratePack(db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(req.params.id, req.sessionId)));
});

app.delete('/api/packs/:id', (req, res) => {
  db.prepare('DELETE FROM payments WHERE pack_id = ? AND session_id = ?').run(req.params.id, req.sessionId);
  const r = db.prepare('DELETE FROM deposit_packs WHERE id = ? AND session_id = ?').run(req.params.id, req.sessionId);
  if (r.changes === 0) return res.status(404).json({ error: 'Pack not found.' });
  res.json({ ok: true });
});

app.post('/api/payments/create-order', async (req, res) => {
  try {
    const { packId } = req.body || {};
    const row = db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(packId, req.sessionId);
    if (!row) return res.status(404).json({ error: 'Pack not found.' });
    if (row.unlocked) return res.json({ alreadyUnlocked: true, pack: hydratePack(row) });
    const provider = selectProviderForCurrency(row.currency);
    const title = `${row.target_name} (${row.tier})`;
    const profile = getUserProfile(req.sessionId);
    if (provider === 'RAZORPAY') {
      const rzp = await createRazorpayOrder({ amount: row.unlock_price, currency: row.currency, packId: row.id, title });
      return res.json({ ...rzp, packId: row.id, amount: rzp.chargedAmount || row.unlock_price, currency: rzp.currency || row.currency, title, prefill: { name: profile.claimantName || '', email: profile.contactEmail || '', contact: '' } });
    }
    if (provider === 'PAYPAL') {
      try {
        const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
        const host = req.headers['x-forwarded-host'] || req.get('host');
        const pp = await createPayPalCheckoutOrder({ amount: row.unlock_price, currency: row.currency, entityId: row.id, returnParam: 'unlock_pack', title, originUrl: `${proto}://${host}` });
        return res.json({ ...pp, packId: row.id, title, amount: row.unlock_price, currency: row.currency });
      } catch (ppErr) {
        console.warn('[PayPal fallback to Razorpay]:', ppErr?.message || ppErr);
        if (getPaymentCapabilities().hasRazorpay) {
          const rzp = await createRazorpayOrder({ amount: row.unlock_price, currency: row.currency, packId: row.id, title });
          return res.json({ ...rzp, packId: row.id, amount: rzp.chargedAmount || row.unlock_price, currency: rzp.currency || row.currency, title, prefill: { name: profile.claimantName || '', email: profile.contactEmail || '', contact: '' }, fallbackFrom: 'PAYPAL' });
        }
        throw ppErr;
      }
    }
    if (provider === 'DODO') {
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const dodo = await createDodoCheckoutSession({ amount: row.unlock_price, currency: row.currency, entityId: row.id, returnParam: 'unlock_pack', title, originUrl: `${proto}://${host}`, email: profile.contactEmail || '' });
      return res.json({ ...dodo, packId: row.id, title, amount: row.unlock_price, currency: row.currency });
    }
    if (provider === 'STRIPE') {
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const stripe = await createStripeCheckoutSession({ amount: row.unlock_price, currency: row.currency, packId: row.id, title, originUrl: `${proto}://${host}` });
      return res.json({ ...stripe, packId: row.id, amount: row.unlock_price, currency: row.currency, title });
    }
    res.json({ orderId: `ord_${crypto.randomBytes(6).toString('hex')}`, packId: row.id, amount: row.unlock_price, currency: row.currency, provider: 'SANDBOX', razorpayKeyId: null, checkoutUrl: null, title });
  } catch (err) { res.status(502).json({ error: err?.message || 'Payment provider failed.' }); }
});

app.post('/api/payments/verify', async (req, res) => {
  try {
    const { packId, orderId, provider = 'SANDBOX', razorpayPaymentId, razorpaySignature } = req.body || {};
    const row = db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(packId, req.sessionId);
    if (!row) return res.status(404).json({ error: 'Pack not found.' });
    if (row.unlocked) return res.json({ ok: true, alreadyUnlocked: true, pack: hydratePack(row) });
    let paymentRef = `pay_${crypto.randomBytes(6).toString('hex')}`;
    if (provider === 'RAZORPAY') {
      if (!verifyRazorpaySignature({ orderId, paymentId: razorpayPaymentId, signature: razorpaySignature, secret: process.env.RAZORPAY_KEY_SECRET })) return res.status(400).json({ error: 'Invalid Razorpay signature.' });
      paymentRef = razorpayPaymentId;
    } else if (provider === 'PAYPAL') {
      const check = await captureAndVerifyPayPalOrder({ orderId, expectedEntityId: row.id });
      if (!check.ok) return res.status(400).json({ error: check.reason || 'PayPal verification failed.' });
      paymentRef = check.paymentRef;
    } else if (provider === 'DODO') {
      const check = await verifyDodoPayment({ paymentId: orderId, expectedEntityId: row.id });
      if (!check.ok) return res.status(400).json({ error: check.reason || 'Dodo verification failed.' });
      paymentRef = check.paymentRef;
    } else if (provider === 'STRIPE') {
      const check = await verifyStripeCheckoutSession({ sessionId: orderId, expectedPackId: row.id });
      if (!check.ok) return res.status(400).json({ error: check.reason || 'Stripe verification failed.' });
      paymentRef = check.paymentRef;
    }
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO payments (id, session_id, pack_id, provider, amount, currency, status, order_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, 'PAID', ?, ?)`).run(paymentRef, req.sessionId, row.id, provider, row.unlock_price, row.currency, orderId || paymentRef, now);
    db.prepare('UPDATE deposit_packs SET unlocked = 1, payment_ref = ?, updated_at = ? WHERE id = ? AND session_id = ?').run(paymentRef, now, row.id, req.sessionId);
    syncPaymentToCloud('depositback', { id: paymentRef, sessionId: req.sessionId, entityId: row.id, provider, amount: row.unlock_price, currency: row.currency, status: 'PAID', orderRef: orderId || paymentRef, createdAt: now });
    trackEvent(req.sessionId, 'PAYMENT_PAID', { path: '#pack', meta: { provider, amount: row.unlock_price, currency: row.currency } });
    res.json({ ok: true, paymentRef, pack: hydratePack(db.prepare('SELECT * FROM deposit_packs WHERE id = ? AND session_id = ?').get(row.id, req.sessionId)) });
  } catch { res.status(500).json({ error: 'Payment verification failed.' }); }
});

app.get('/guides/:slug', (req, res, next) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'depositback-ghyk.onrender.com';
  const html = renderSeoGuideHtml(req.params.slug, `${proto}://${host}`);
  if (!html) return next();
  trackEvent(req.sessionId, 'PAGE_HIT', { path: `/guides/${req.params.slug}`, source: 'seo_guide' });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(injectCloudflareBeacon(html));
});

const DIST_DIR = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(DIST_DIR)) {
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  app.use(express.static(DIST_DIR, { index: false, maxAge: '1d' }));
  app.get('/{*splat}', (req, res) => {
    try {
      const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const safePath = /^\/[A-Za-z0-9/_-]*$/.test(req.path || '') ? req.path : '/';
      let html = fs.readFileSync(indexHtmlPath, 'utf8');
      if (host) {
        html = html.replace('content="https://depositback-ghyk.onrender.com/"', `content="${proto}://${host}${safePath}"`);
        html = html.replaceAll('https://depositback-ghyk.onrender.com', `${proto}://${host}`);
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(injectCloudflareBeacon(html));
    } catch { res.sendFile(indexHtmlPath); }
  });
}

hydrateFromCloud('depositback', db, 'pack_id').finally(() => {
  app.listen(PORT, '0.0.0.0', () => {
    const persist = getPersistenceConfig();
    console.log(`\n🏠 DepositBack API running on http://0.0.0.0:${PORT} (${IS_PRODUCTION ? 'PRODUCTION' : 'DEV'}) | Persistence: ${persist.mode}`);
  });
});
