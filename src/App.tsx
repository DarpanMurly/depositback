import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

const VAULT_KEY = 'depositback_vault_v1';
const FINRIGHTS_SUITE: { name: string; tag: string; url: string; current?: boolean }[] = [{"name":"FlightClaim","tag":"EU261 / US DOT / DGCA Cash","url":"https://flightclaim-co74.onrender.com/?utm_source=crosslink_depositback","current":false},{"name":"CreditFix","tag":"RBI ₹100/Day & FCRA § 611","url":"https://creditfix.onrender.com/?utm_source=crosslink_depositback","current":false},{"name":"DepositBack","tag":"Deposit 2x–3x Treble Damages","url":"#check","current":true},{"name":"BillCut","tag":"Hospital Bill 0% Cut","url":"https://billcut.onrender.com/?utm_source=crosslink_depositback","current":false},{"name":"FraudShield","tag":"UPI/Card Zero-Liability","url":"https://fraudshield-zl2n.onrender.com/?utm_source=crosslink_depositback","current":false}];
const STATUS_LIST: string[] = ["DRAFT","DEMAND_SENT","COURT_FILED","DEPOSIT_RECOVERED"];

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [tab, setTab] = useState<'check' | 'notice' | 'pack' | 'admin'>(() =>
    window.location.hash === '#admin' ? 'admin' : 'check'
  );
  const [health, setHealth] = useState<any>(null);
  const [meta, setMeta] = useState<any>(null);
  const [checks, setChecks] = useState<any[]>([]);
  const [packs, setPacks] = useState<any[]>([]);
  const [activeCheck, setActiveCheck] = useState<any>(null);
  const [activePack, setActivePack] = useState<any>(null);
  const [activeDocIdx, setActiveDocIdx] = useState(0);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  // Calculator form state
  const [regime, setRegime] = useState('INDIA_MTA');
  const [f1, setF1] = useState('Koramangala Property Owner');
  const [f2, setF2] = useState('Bengaluru, Karnataka');
  const [n1, setN1] = useState(28);
  const [n2, setN2] = useState(150000);
  const [flagBool, setFlagBool] = useState(true);
  const [billText, setBillText] = useState('CPT 99285 ER Level 5 Visit $2,450\nOut-of-network Anesthesiologist Balance Bill $1,890\nIV Saline Hydration (Duplicate) $680');

  // Quick notice state
  const [quickOut, setQuickOut] = useState<any>(null);

  // Pack builder state
  const [packJurisdiction, setPackJurisdiction] = useState<'IN' | 'GLOBAL'>('IN');
  const [packTier, setPackTier] = useState<'SOLO' | 'PRIORITY'>('SOLO');
  const [packTarget, setPackTarget] = useState('Koramangala Property Owner');
  const [packRef, setPackRef] = useState('APT-402-LEASE');
  const [packPnr, setPackPnr] = useState('REF-2026');
  const [packClaimant, setPackClaimant] = useState('');
  const [packDate, setPackDate] = useState('2026-12-20');
  const [packAmountText, setPackAmountText] = useState('₹1,50,000 + Statutory Interest');

  // Admin state
  const [adminSecret, setAdminSecret] = useState('');
  const [adminStats, setAdminStats] = useState<any>(null);
  const [adminErr, setAdminErr] = useState('');

  const restoreAttemptedRef = useRef(false);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3800);
  };

  async function refreshDashboard(allowRestore = false) {
    const res = await fetch('/api/dashboard', { credentials: 'include' });
    if (!res.ok) return;
    const data = await res.json();
    const serverChecks = data.checks || [];
    const serverPacks = data.packs || [];
    if (allowRestore && !restoreAttemptedRef.current && serverChecks.length === 0 && serverPacks.length === 0) {
      restoreAttemptedRef.current = true;
      try {
        const cached = JSON.parse(localStorage.getItem(VAULT_KEY) || 'null');
        if (cached && ((cached.checks || []).length > 0 || (cached.packs || []).length > 0)) {
          await fetch('/api/sync/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(cached),
          });
          return refreshDashboard(false);
        }
      } catch {
        // ignore
      }
    }
    setChecks(serverChecks);
    setPacks(serverPacks);
    if (serverChecks.length > 0 && !activeCheck) setActiveCheck(serverChecks[0]);
    if (serverPacks.length > 0 && !activePack) setActivePack(serverPacks[0]);
    try {
      localStorage.setItem(VAULT_KEY, JSON.stringify({ checks: serverChecks, packs: serverPacks }));
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === '#admin') setTab('admin');
    };
    window.addEventListener('hashchange', onHash);
    const qs = new URLSearchParams(window.location.search);
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ eventType: 'PAGE_HIT', path: window.location.pathname || '/', source: qs.get('utm_source') || 'direct' }),
    }).catch(() => {});

    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => {});
    fetch('/api/meta').then((r) => r.json()).then(setMeta).catch(() => {});
    refreshDashboard(true);

    const unlockPack = qs.get('unlock_pack');
    const paypalReturn = qs.get('paypal_return') === '1';
    const paypalToken = qs.get('token');
    const dodoReturn = qs.get('dodo_return') === '1';
    const dodoPid = qs.get('payment_id');
    const stripeSid = qs.get('stripe_session_id');

    const verifyReturn = (provider: string, orderId: string, label: string) => {
      fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ packId: unlockPack, orderId, provider }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.ok && d.pack) {
            setActivePack(d.pack);
            setTab('pack');
            flash(`${label} verified — Complete 5-Asset Pack unlocked!`);
            refreshDashboard(false);
            window.history.replaceState({}, '', '/');
          }
        })
        .catch(() => {});
    };

    if (paypalReturn && paypalToken && unlockPack) verifyReturn('PAYPAL', paypalToken, 'PayPal payment');
    else if (dodoReturn && dodoPid && unlockPack) verifyReturn('DODO', dodoPid, 'Dodo payment');
    else if (stripeSid && unlockPack) verifyReturn('STRIPE', stripeSid, 'Stripe payment');

    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  async function runCheck(demoId?: string) {
    setBusy(true);
    try {
      const payload = demoId
        ? { demoId }
        : {
            regime: regime,
            landlordName: f1,
            cityState: f2,
            daysSinceMoveOut: Number(n1) || 0,
            withheldAmount: Number(n2) || 0,
            fakePaintingDeducted: flagBool,
          };
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audit failed');
      setActiveCheck(data);
      setPackTarget(data.airline || data.lender || data.landlordName || data.hospitalName || data.bankName || f1);
      if (data.flightNo) setPackRef(data.flightNo);
      setPackAmountText(data.estimatedCashText || packAmountText);
      setPackJurisdiction(String(data.regime || '').startsWith('INDIA') ? 'IN' : 'GLOBAL');
      await refreshDashboard(false);
      flash('Statutory recovery audit complete!');
    } catch (e: any) {
      flash(e?.message || 'Could not run check');
    } finally {
      setBusy(false);
    }
  }

  async function generateQuickNotice() {
    setBusy(true);
    try {
      const res = await fetch('/api/quick-notice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ regime, landlordName: f1, cityState: f2 }),
      });
      const data = await res.json();
      setQuickOut(data);
      flash('Free statutory quick notice ready to copy!');
    } catch {
      flash('Could not generate notice');
    } finally {
      setBusy(false);
    }
  }

  async function createPack(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { jurisdiction: packJurisdiction, tier: packTier, targetName: packTarget, refCode: packRef, claimantName: packClaimant || 'Claimant Name', incidentDate: packDate, regime, claimAmountText: packAmountText };
      const res = await fetch('/api/packs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pack creation failed');
      setActivePack(data);
      setActiveDocIdx(0);
      await refreshDashboard(false);
      flash('5-Asset Recovery Pack generated! Preview below or unlock full copy/download.');
    } catch (err: any) {
      flash(err?.message || 'Failed to build pack');
    } finally {
      setBusy(false);
    }
  }

  async function unlockPack(pack: any) {
    setBusy(true);
    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ packId: pack.id }),
      });
      const ord = await res.json();
      if (!res.ok) throw new Error(ord.error || 'Order creation failed');
      if (ord.alreadyUnlocked && ord.pack) {
        setActivePack(ord.pack);
        return;
      }
      if ((ord.provider === 'STRIPE' || ord.provider === 'DODO' || ord.provider === 'PAYPAL') && ord.checkoutUrl) {
        window.location.href = ord.checkoutUrl;
        return;
      }
      if (ord.provider === 'RAZORPAY' && ord.razorpayKeyId) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) throw new Error('Razorpay checkout script failed to load.');
        const rzp = new window.Razorpay({
          key: ord.razorpayKeyId,
          amount: ord.amountInSubunits,
          currency: ord.currency,
          name: 'DepositBack',
          description: ord.title || 'DepositBack 5-Asset Pack',
          order_id: ord.orderId,
          prefill: ord.prefill || {},
          theme: { color: '#f59e0b' },
          handler: async (resp: any) => {
            const vRes = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                packId: pack.id,
                orderId: ord.orderId,
                provider: 'RAZORPAY',
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              }),
            });
            const vData = await vRes.json();
            if (vRes.ok && vData.pack) {
              setActivePack(vData.pack);
              await refreshDashboard(false);
              flash('Payment verified — All 5 documents unlocked!');
            }
          },
        });
        rzp.open();
        return;
      }
      // Safe Sandbox local demo unlock
      const vRes = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ packId: pack.id, orderId: ord.orderId, provider: 'SANDBOX' }),
      });
      const vData = await vRes.json();
      if (vRes.ok && vData.pack) {
        setActivePack(vData.pack);
        await refreshDashboard(false);
        flash('Sandbox Demo Unlock complete — All 5 documents ready!');
      }
    } catch (err: any) {
      flash(err?.message || 'Payment failed');
    } finally {
      setBusy(false);
    }
  }

  async function updatePackStatus(packId: string, status: string) {
    const res = await fetch(`/api/packs/${encodeURIComponent(packId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const updated = await res.json();
      setActivePack(updated);
      refreshDashboard(false);
    }
  }

  async function deletePack(packId: string) {
    await fetch(`/api/packs/${encodeURIComponent(packId)}`, { method: 'DELETE', credentials: 'include' });
    if (activePack?.id === packId) setActivePack(null);
    refreshDashboard(false);
  }

  async function loadAdmin() {
    setAdminErr('');
    const res = await fetch('/api/admin/stats', { headers: { Authorization: `Bearer ${adminSecret}` } });
    const data = await res.json();
    if (!res.ok) { setAdminErr(data.error || 'Unauthorized'); return; }
    setAdminStats(data);
  }

  const samples = meta?.sampleClaims || meta?.sampleCases || [];
  const priceLabel = packJurisdiction === 'IN'
    ? (packTier === 'SOLO' ? '₹199' : '₹499')
    : (packTier === 'SOLO' ? '$15' : '$35');

  return (
    <div className="min-h-screen bg-[#080c14] text-slate-100 flex flex-col">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-sm font-medium text-white shadow-2xl">
          {toast}
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080c14]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-lg">DepositBack</span>
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  FinRights Suite
                </span>
              </div>
              <p className="text-[11px] text-slate-400">0% Commission Statutory Recovery</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => setTab('check')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === 'check' ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`}>
              1. Free Calculator
            </button>
            <button onClick={() => setTab('notice')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === 'notice' ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`}>
              2. Free Demand Snippet
            </button>
            <button onClick={() => setTab('pack')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === 'pack' ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`}>
              3. 5-Asset Pack ({packs.length})
            </button>
            <a href="https://shieldsuite-hub.onrender.com/" target="_blank" rel="noreferrer" className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white">
              All 15 Apps ↗
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <section className="mb-8 rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-slate-950 p-6 md:p-8">
          <div className={`mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wide ${'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
            <Sparkles className="h-3.5 w-3.5" />
            US 2x–3x TREBLE DAMAGES • INDIA MODEL TENANCY ACT
          </div>
          <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight text-white md:text-4xl">
            Recover Your Full Security Deposit & Crush Fake Painting Deductions
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300 md:text-base">
            Audit state return deadlines (CA 21d, NY 14d, TX/MA 30d) for 2x–3x statutory damages or India Model Tenancy Act s.11 handover-day rules free — zero lawyer fees.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Zero signup or bank login needed</span>
            <span className="inline-flex items-center gap-1.5"><Lock className="h-4 w-4 text-sky-400" /> Private HttpOnly session vault</span>
            {health?.rulesVersion && <span className="font-mono text-slate-500">Rules: {health.rulesVersion}</span>}
          </div>
        </section>

        {tab === 'check' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">Instant 1-Click Realistic Demos</h2>
                <div className="mt-3 space-y-2">
                  {samples.map((s: any) => (
                    <button
                      key={s.id}
                      disabled={busy}
                      onClick={() => runCheck(s.id)}
                      className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-900"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">Custom Statutory Calculator</h2>
                <div className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">Jurisdiction / Statutory Regime</label>
                    <select value={regime} onChange={(e) => setRegime(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                      <option value="INDIA_MTA">India Model Tenancy Act</option>
                      <option value="US_CA">California (21d • 3x)</option>
                      <option value="US_NY">New York (14d Forfeit)</option>
                      <option value="US_TX">Texas (30d • 3x)</option>
                      <option value="US_MA">Massachusetts (30d • 3x)</option>
                      <option value="US_OTHER">Other US State</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">Landlord / Property Manager</label>
                    <input value={f1} onChange={(e) => setF1(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-400">City / State</label>
                    <input value={f2} onChange={(e) => setF2(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">Days Since Move-Out</label>
                      <input type="number" value={n1} onChange={(e) => setN1(Number(e.target.value))} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">Deposit Withheld</label>
                      <input type="number" value={n2} onChange={(e) => setN2(Number(e.target.value))} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <input type="checkbox" checked={flagBool} onChange={(e) => setFlagBool(e.target.checked)} className="rounded border-slate-700" />
                    Landlord deducted arbitrary painting / normal wear-and-tear
                  </label>
                  <button disabled={busy} onClick={() => runCheck()} className={`w-full rounded-xl py-2.5 text-sm font-bold transition ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>
                    {busy ? 'Calculating...' : 'Run Free Statutory Audit'}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-5 lg:col-span-7">
              {activeCheck ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{activeCheck.statutoryRule}</span>
                      <h3 className="mt-1 text-xl font-extrabold text-white">{activeCheck.estimatedCashText}</h3>
                      <p className="mt-1 text-xs text-slate-400">{activeCheck.title || `${activeCheck.airline} ${activeCheck.flightNo}`}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-xl border px-3 py-1.5 text-center ${'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>
                        <div className="text-[10px] uppercase">Strength</div>
                        <div className="text-lg font-extrabold">{activeCheck.strengthScore}/100 ({activeCheck.grade})</div>
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    {(activeCheck.rights || []).map((r: string, i: number) => (
                      <div key={i} className="flex gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-sm text-slate-200">
                        <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${'text-amber-400'}`} />
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-3">
                    <button onClick={() => setTab('pack')} className={`rounded-xl px-4 py-2.5 text-sm font-bold ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>
                      Build Complete 5-Asset 0% Pack →
                    </button>
                    <button onClick={() => { setTab('notice'); generateQuickNotice(); }} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800">
                      Get Free Portal Notice
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center">
                  <Scale className={`h-10 w-10 ${'text-amber-400'}`} />
                  <h3 className="mt-3 text-lg font-bold text-white">Run a 1-Click Demo or Enter Your Case</h3>
                  <p className="mt-1 max-w-md text-sm text-slate-400">
                    Instantly see your exact statutory recovery amount, deadline violations, and regulator escalation path — 100% free with zero signup.
                  </p>
                </div>
              )}

              {checks.length > 0 && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Saved Session Audits ({checks.length})</h3>
                  <div className="mt-3 space-y-2">
                    {checks.slice(0, 5).map((c: any) => (
                      <button key={c.id} onClick={() => setActiveCheck(c)} className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2 text-left text-xs hover:border-slate-600">
                        <span className="font-semibold text-slate-200">{c.title || `${c.airline} ${c.flightNo}`}</span>
                        <span className={`font-bold ${'text-amber-400'}`}>{c.estimatedCashText}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'notice' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Free Instant Statutory Quick Notice & Official Portal</h2>
                <p className="text-xs text-slate-400">Copy-paste ready notice citing governing statutes — 100% free with zero signup.</p>
              </div>
              <button disabled={busy} onClick={generateQuickNotice} className={`rounded-xl px-4 py-2 text-sm font-bold ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>
                {busy ? 'Generating...' : 'Generate Free Notice'}
              </button>
            </div>
            {quickOut && (
              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-sm">
                  <span className="font-semibold text-white">{quickOut.portalName}</span>
                  <a href={quickOut.portalUrl} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1 text-xs font-bold ${'text-amber-400'}`}>
                    Open Official Portal <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                  {quickOut.quickNotice || quickOut.quickEmail}
                </pre>
                <button onClick={() => { navigator.clipboard.writeText(quickOut.quickNotice || quickOut.quickEmail || ''); flash('Copied free notice!'); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                  <Copy className="h-3.5 w-3.5" /> Copy Notice
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'pack' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={createPack} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">Generate 5-Asset 0% Commission Pack</h2>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPackJurisdiction('IN')} className={`rounded-lg border py-2 text-xs font-bold ${packJurisdiction === 'IN' ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'}`}>
                  India (₹ INR)
                </button>
                <button type="button" onClick={() => setPackJurisdiction('GLOBAL')} className={`rounded-lg border py-2 text-xs font-bold ${packJurisdiction === 'GLOBAL' ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'}`}>
                  Global ($ USD)
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPackTier('SOLO')} className={`rounded-lg border py-2 text-xs font-bold ${packTier === 'SOLO' ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'}`}>
                  {packJurisdiction === 'IN' ? 'Standard Demand (₹199)' : 'Demand + Rebuttal ($15)'}
                </button>
                <button type="button" onClick={() => setPackTier('PRIORITY')} className={`rounded-lg border py-2 text-xs font-bold ${packTier !== 'SOLO' ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'}`}>
                  {packJurisdiction === 'IN' ? 'Full Legal Notice (₹499)' : 'Small Claims Pack ($35)'}
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Landlord / Management Co.</label>
                <input required value={packTarget} onChange={(e) => setPackTarget(e.target.value)} placeholder="Landlord Name / Residential LLC" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Property / Lease Ref</label>
                  <input value={packRef} onChange={(e) => setPackRef(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Move-Out Date</label>
                  <input value={packDate} onChange={(e) => setPackDate(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                </div>
              </div>
              
              <div>
                <label className="mb-1 block text-xs text-slate-400">Tenant Full Name</label>
                <input value={packClaimant} onChange={(e) => setPackClaimant(e.target.value)} placeholder="Your full name" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Claim Amount / Relief</label>
                <input value={packAmountText} onChange={(e) => setPackAmountText(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              </div>
              <button disabled={busy} type="submit" className={`w-full rounded-xl py-2.5 text-sm font-bold ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>
                {busy ? 'Generating 5 Documents...' : `Build 5-Asset Pack (${priceLabel} Flat)`}
              </button>
            </form>

            <div className="space-y-4 lg:col-span-7">
              {activePack ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <h3 className="text-base font-bold text-white">{activePack.airline || activePack.targetName} — 5-Asset Pack</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{activePack.unlocked ? 'UNLOCKED' : 'PREVIEW MODE'}</span>
                        <select value={activePack.status} onChange={(e) => updatePackStatus(activePack.id, e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-white">
                          {STATUS_LIST.map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!activePack.unlocked && (
                        <button disabled={busy} onClick={() => unlockPack(activePack)} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>
                          <Unlock className="h-3.5 w-3.5" /> Unlock Full Pack ({activePack.currency === 'USD' ? `$${activePack.unlockPrice}` : `₹${activePack.unlockPrice}`})
                        </button>
                      )}
                      <button onClick={() => deletePack(activePack.id)} className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-rose-400" title="Delete Pack">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {(activePack.pack?.documents || []).map((doc: any, idx: number) => (
                      <button key={doc.id} onClick={() => setActiveDocIdx(idx)} className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${activeDocIdx === idx ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}>
                        #{idx + 1} {doc.category}
                      </button>
                    ))}
                  </div>

                  {activePack.pack?.documents?.[activeDocIdx] && (
                    <div className="mt-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-white">{activePack.pack.documents[activeDocIdx].title}</h4>
                        {activePack.unlocked && (
                          <div className="flex gap-2">
                            <button onClick={() => { navigator.clipboard.writeText(activePack.pack.documents[activeDocIdx].content); flash('Copied document!'); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800">
                              <Copy className="h-3.5 w-3.5" /> Copy
                            </button>
                            <button onClick={() => downloadText(activePack.pack.documents[activeDocIdx].filename, activePack.pack.documents[activeDocIdx].content)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800">
                              <Download className="h-3.5 w-3.5" /> Download
                            </button>
                          </div>
                        )}
                      </div>
                      <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                        {activePack.pack.documents[activeDocIdx].content}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center">
                  <FileText className={`h-10 w-10 ${'text-amber-400'}`} />
                  <h3 className="mt-3 text-base font-bold text-white">5-Asset Statutory Recovery Pack</h3>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    Generates tailored formal demand letters, excuse rebuttals, regulator/ombudsman petitions, and evidence checklists in one flat-fee kit.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'admin' && (
          <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <h2 className="text-lg font-bold text-white">Owner Analytics Console</h2>
            <div className="mt-4 flex gap-2">
              <input type="password" value={adminSecret} onChange={(e) => setAdminSecret(e.target.value)} placeholder="Enter ADMIN_SECRET" className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              <button onClick={loadAdmin} className={`rounded-lg px-4 py-2 text-sm font-bold ${'bg-amber-500 hover:bg-amber-400 text-slate-950'}`}>Unlock</button>
            </div>
            {adminErr && <p className="mt-2 text-xs text-rose-400">{adminErr}</p>}
            {adminStats && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3"><div className="text-slate-400">Total Hits</div><div className="text-xl font-bold text-white">{adminStats.traffic?.totalHits}</div></div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3"><div className="text-slate-400">Audits / Packs</div><div className="text-xl font-bold text-white">{adminStats.funnel?.totalChecks} / {adminStats.funnel?.totalPacks}</div></div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3"><div className="text-slate-400">Revenue INR</div><div className="text-xl font-bold text-emerald-400">₹{adminStats.financials?.revenueINR}</div></div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3"><div className="text-slate-400">Revenue USD</div><div className="text-xl font-bold text-sky-400">${adminStats.financials?.revenueUSD}</div></div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="mt-12 border-t border-slate-800/80 bg-slate-950/80 py-8">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">FinRights Suite — 0% Commission Consumer Money Recovery</span>
            <div className="flex flex-wrap gap-3 text-xs">
              <a href="/guides/landlord-not-returning-security-deposit-india-legal-notice" className={`hover:underline ${'text-amber-400'}`}>India Landlord Deposit & Painting Trap Guide</a>
              <a href="/guides/security-deposit-deadline-treble-damages-by-state-us" className={`hover:underline ${'text-amber-400'}`}>US State Deposit Deadlines & 3x Damages</a>
              <a href="https://shieldsuite-hub.onrender.com/" target="_blank" rel="noreferrer" className="text-slate-300 hover:text-white">All 15 Apps Hub ↗</a>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {FINRIGHTS_SUITE.map((item) => (
              <a key={item.name} href={item.url} className={`rounded-xl border p-3 transition ${item.current ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'}`}>
                <div className="text-xs font-bold text-white">{item.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{item.tag}</div>
              </a>
            ))}
          </div>
          <p className="mt-5 text-[11px] text-slate-500">
            DepositBack provides statutory self-help calculators and document templates for educational & consumer-rights use and does not constitute formal legal representation.
          </p>
        </div>
      </footer>
    </div>
  );
}
