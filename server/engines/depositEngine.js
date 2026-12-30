import fs from 'node:fs';
import path from 'node:path';
import { runCalibratedDecision } from './geminiClient.js';

export const TENANCY_STANDARDS = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'server/rules/tenancy-standards.json'), 'utf8'));

export const SAMPLE_CASES = [
  {
    id: 'india_bengaluru_painting',
    label: 'India (Bengaluru): Landlord Withholding ₹1,50,000 + Fake "₹45,000 Painting/Cleaning" Cut',
    regime: 'INDIA_MTA',
    landlordName: 'Prestige Koramangala Landlord',
    cityState: 'Bengaluru, Karnataka',
    depositAmount: 150000,
    withheldAmount: 150000,
    daysSinceMoveOut: 28,
    fakePaintingDeducted: true,
    noReceiptsProvided: true,
  },
  {
    id: 'us_ca_21_day_miss',
    label: 'California (§ 1950.5): Missed 21-Day Deadline on $3,200 Deposit ($9,600 Treble Leverage!)',
    regime: 'US_CA',
    landlordName: 'Bayview Residential LLC',
    cityState: 'San Francisco, CA',
    depositAmount: 3200,
    withheldAmount: 3200,
    daysSinceMoveOut: 34,
    fakePaintingDeducted: true,
    noReceiptsProvided: true,
  },
  {
    id: 'us_ny_14_day_forfeit',
    label: 'New York (GOL § 7-108): Missed 14-Day Itemized Rule on $2,800 Deposit (Forfeits ALL Deductions!)',
    regime: 'US_NY',
    landlordName: 'Brooklyn Heights Properties',
    cityState: 'Brooklyn, NY',
    depositAmount: 2800,
    withheldAmount: 1950,
    daysSinceMoveOut: 22,
    fakePaintingDeducted: true,
    noReceiptsProvided: true,
  },
];

export async function runStatutoryAudit(input = {}) {
  let d = null;
  if (input.demoId) {
    const sample = SAMPLE_CASES.find((s) => s.id === input.demoId);
    if (!sample) throw new Error('Unknown demo deposit case.');
    d = { ...sample };
  } else {
    const landlordName = String(input.landlordName || '').trim();
    if (!landlordName) throw new Error('Landlord / property manager name is required.');
    d = {
      regime: TENANCY_STANDARDS.states[input.regime] ? input.regime : 'INDIA_MTA',
      landlordName,
      cityState: String(input.cityState || 'India / US').trim(),
      depositAmount: Number(input.depositAmount) || 0,
      withheldAmount: Number(input.withheldAmount) || Number(input.depositAmount) || 0,
      daysSinceMoveOut: Math.max(0, Number(input.daysSinceMoveOut) || 0),
      fakePaintingDeducted: Boolean(input.fakePaintingDeducted),
      noReceiptsProvided: input.noReceiptsProvided !== false,
    };
  }

  const rule = TENANCY_STANDARDS.states[d.regime] || TENANCY_STANDARDS.states.INDIA_MTA;
  const isIndia = d.regime === 'INDIA_MTA';
  const currencySymbol = isIndia ? '₹' : '$';
  const deadlineMissed = d.daysSinceMoveOut > rule.deadlineDays;
  const rights = [];
  let strengthScore = 72;
  let totalCash = d.withheldAmount;

  if (isIndia) {
    const interest = Math.round(d.withheldAmount * 0.12 * (Math.max(30, d.daysSinceMoveOut) / 365));
    totalCash = d.withheldAmount + interest;
    strengthScore = deadlineMissed ? 92 : 84;
    rights.push(`Model Tenancy Act 2021 s.11 & Contract Act: Security deposit must be refunded upon key handover; delayed retention attracts 12%–18% p.a. statutory interest (~₹${interest.toLocaleString('en-IN')} accrued).`);
    if (d.fakePaintingDeducted) {
      strengthScore = Math.min(96, strengthScore + 4);
      rights.push('ILLEGAL DEDUCTION FLAGGED: Arbitrary 1-month "painting & deep-cleaning" cuts for ordinary wear-and-tear are unenforceable without itemized GST invoices & pre-move-in joint inspection proof.');
    }
    rights.push('Zero-Lawyer Escalation: Send a formal Legal Demand Notice (RPAD + Email + WhatsApp), then file online via Rent Authority / National Consumer Helpline (1915) / e-Daakhil.');
  } else {
    if (deadlineMissed) {
      totalCash = Math.round(d.withheldAmount * rule.multiplier);
      strengthScore = 96;
      rights.push(`STATUTORY DEADLINE MISSED (${d.daysSinceMoveOut}d > ${rule.deadlineDays}-day ${rule.name} limit): Landlord forfeits deduction rights and faces up to ${rule.multiplier}x recovery ($${totalCash.toLocaleString('en-US')}) in Small Claims Court!`);
    } else {
      strengthScore = 82;
      rights.push(`Within ${rule.deadlineDays}-Day Window (Day ${d.daysSinceMoveOut}): Serve forwarding address & move-out video notice today to trigger strict ${rule.name} penalties on Day ${rule.deadlineDays + 1}.`);
    }
    if (d.fakePaintingDeducted) rights.push('Normal Wear-and-Tear Protection: Paint touch-ups, nail holes, and routine carpet wear after 1–2+ years of tenancy CANNOT legally be deducted from your deposit.');
    if (d.noReceiptsProvided) rights.push('Missing Itemized Receipts: Under state deposit statutes, lump-sum estimates without actual vendor invoices are void.');
  }

  const estimatedCashText = `${currencySymbol}${totalCash.toLocaleString()} (${currencySymbol}${d.withheldAmount.toLocaleString()} deposit${totalCash > d.withheldAmount ? ` + statutory ${isIndia ? 'interest' : 'treble/double damages'}` : ''})`;
  const grade = strengthScore >= 90 ? 'A' : strengthScore >= 78 ? 'B' : 'C';

  const decision = await runCalibratedDecision({
    prompt: `Security deposit dispute: ${d.regime}, withheld=${d.withheldAmount}, days=${d.daysSinceMoveOut}, fakePainting=${d.fakePaintingDeducted}, noReceipts=${d.noReceiptsProvided}.`,
    choices: ['STRONG_TREBLE_OR_INTEREST_DEMAND', 'ILLEGAL_DEDUCTION_REBUTTAL', 'PRESERVE_DEADLINE_EVIDENCE'],
  });

  return {
    ...d,
    title: `${d.landlordName} (${d.cityState})`,
    statutoryRule: rule.name,
    deadlineDays: rule.deadlineDays,
    deadlineMissed,
    totalCash,
    currencySymbol,
    estimatedCashText,
    rights,
    strengthScore,
    grade,
    decisionSignal: decision || { choice: deadlineMissed ? 'STRONG_TREBLE_OR_INTEREST_DEMAND' : 'ILLEGAL_DEDUCTION_REBUTTAL', confidence: 94 },
    engineUsed: decision ? 'DEPOSITBACK_STATUTORY_PLUS_GEMINI_DECISION_2' : 'DEPOSITBACK_STATUTORY_ENGINE',
    rulesVersion: TENANCY_STANDARDS.rulesVersion,
  };
}

export function generateFreeQuickKit({ regime = 'INDIA_MTA', landlordName = 'Landlord' }) {
  if (regime !== 'INDIA_MTA') {
    const r = TENANCY_STANDARDS.states[regime] || TENANCY_STANDARDS.states.US_CA;
    return {
      portalName: `Small Claims Court + ${r.name}`,
      portalUrl: 'https://www.usa.gov/tenant-rights',
      quickNotice: `Subject: Formal Statutory Security Deposit Demand (${r.name})\n\nDear ${landlordName},\nThe statutory ${r.deadlineDays}-day deadline under ${r.name} to return my security deposit or provide an itemized statement with actual receipts has expired. Please remit full refund within 7 calendar days to avoid a Small Claims filing seeking ${r.multiplier}x statutory damages and court costs.`,
    };
  }
  return {
    portalName: 'India Rent Authority / e-Daakhil Consumer Portal / NCH 1915',
    portalUrl: 'https://edaakhil.nic.in/',
    quickNotice: `Subject: Formal Demand for Refund of Security Deposit & Rejection of Arbitrary Painting Deductions\n\nDear ${landlordName},\nKeys and vacant possession were handed over in good condition. Arbitrary deductions for normal wear-and-tear painting/cleaning without itemized GST invoices are unlawful under Model Tenancy Act 2021 s.11 & Indian Contract Act. Please transfer the full refundable deposit via NEFT/UPI within 7 days, failing which I will serve a formal legal notice & file for principal + 18% interest.`,
  };
}
