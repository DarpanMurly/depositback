const GUIDES = {
  'landlord-not-returning-security-deposit-india-legal-notice': {
    title: 'Landlord Not Returning Security Deposit in India? Legal Notice & Painting Deduction Guide (2026)',
    description: 'Stop landlords from deducting arbitrary 1-month painting charges or stalling security deposit refunds in Bengaluru, Mumbai, Delhi & Pune under Model Tenancy Act 2021.',
    h1: 'Landlord Not Returning Security Deposit in India? Fight Fake Painting Deductions',
    intro: 'In Bengaluru, Mumbai, Pune, and Gurugram, landlords routinely withhold ₹50,000–₹3,00,000 deposits or invent blanket 1-month "painting and deep cleaning" deductions. Here is how Indian law protects tenants.',
    bullets: [
      'Model Tenancy Act 2021 s.11: Residential deposits are capped at 2 months and refundable upon vacating after deducting only proven arrears or actual damage.',
      'Normal Wear & Tear Is NOT Deductible: Faded paint, minor wall marks, and routine cleaning cannot be charged without itemized GST bills.',
      'Send a 7-Day Written Demand (Email + WhatsApp + RPAD): Most landlords release funds once they see timestamped move-out photos + interest warning.',
    ],
    faq: [
      { q: 'Can my landlord deduct 1 full month rent for painting without a bill?', a: 'Not legally for ordinary wear and tear—unless you expressly caused abnormal damage and the landlord produces an itemized third-party GST painting invoice.' },
    ],
  },
  'security-deposit-deadline-treble-damages-by-state-us': {
    title: 'US Security Deposit Return Deadlines & 2x–3x Treble Damages by State (CA, NY, TX, MA)',
    description: 'Check your state security deposit deadline (CA 21 days, NY 14 days, TX/MA 30 days) and calculate 2x–3x statutory damages when a landlord fails to provide itemized receipts.',
    h1: 'US Security Deposit Deadlines & 2x–3x Treble Damages Calculator (2026)',
    intro: 'State tenant protection laws impose strict return deadlines—and landlords who miss them often forfeit all deduction rights and owe 2x to 3x your deposit in Small Claims Court.',
    bullets: [
      'New York (GOL § 7-108): Strict 14-day itemized statement rule — missing Day 14 forfeits ALL right to retain any portion of the deposit!',
      'California (Civ. Code § 1950.5): 21-day deadline with receipts for deductions over $125; up to 2x additional bad-faith damages (3x total).',
      'Texas & Massachusetts: 30-day deadline backed by 3x treble statutory damages plus attorney fees.',
    ],
    faq: [
      { q: 'Do I need a lawyer to recover my security deposit?', a: 'No. Security deposit claims are designed for Small Claims Court—and a statute-citing 7-day demand letter settles most disputes without ever setting foot in court.' },
    ],
  },
};

export function renderSeoGuideHtml(slug, origin) {
  const g = GUIDES[slug];
  if (!g) return null;
  const canonical = `${origin}/guides/${slug}`;
  const faqSchema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="google-site-verification" content="KuQi7L92Hg_wSSkpNcxzSD2WLmTDtTCjH25ZDX73IFg"/><title>${g.title}</title><meta name="description" content="${g.description}"/><link rel="canonical" href="${canonical}"/><meta property="og:title" content="${g.title}"/><meta property="og:description" content="${g.description}"/><meta property="og:image" content="${origin}/og-card.jpg"/><script type="application/ld+json">${JSON.stringify(faqSchema)}</script><style>body{font-family:Inter,system-ui,sans-serif;background:#080c14;color:#e2e8f0;max-width:780px;margin:0 auto;padding:36px 20px;line-height:1.7}a{color:#fbbf24}h1{font-size:2rem;line-height:1.25;color:#fff}h2{color:#fcd34d;margin-top:2rem}.cta{display:inline-block;margin-top:20px;padding:12px 22px;background:#f59e0b;color:#451a03;font-weight:700;border-radius:10px;text-decoration:none}li{margin:10px 0}</style></head><body><p><a href="${origin}/">← Back to DepositBack Calculator</a></p><h1>${g.h1}</h1><p>${g.intro}</p><h2>Key Legal Protections</h2><ul>${g.bullets.map((b) => `<li>${b}</li>`).join('')}</ul><h2>Frequently Asked Questions</h2>${g.faq.map((f) => `<h3>${f.q}</h3><p>${f.a}</p>`).join('')}<a class="cta" href="${origin}/?utm_source=seo_guide">Run Free DepositBack Deadline & Damages Audit →</a></body></html>`;
}
