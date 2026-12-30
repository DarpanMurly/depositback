import { generateStructuredJson } from './geminiClient.js';

export async function generateRecoveryPack(input) {
  const { jurisdiction = 'IN', tier = 'SOLO', targetName = 'Landlord / Property Manager', refCode = 'LEASE-2026', claimantName = 'Tenant Name', incidentDate = '2026-12-01', regime = 'INDIA_MTA', claimAmountText = '₹1,50,000 + Interest' } = input;
  const isIndia = jurisdiction === 'IN';
  const currency = isIndia ? 'INR' : 'USD';
  const unlockPrice = isIndia ? (tier === 'PRIORITY' ? 499 : 199) : (tier === 'PRIORITY' ? 35 : 15);
  const today = new Date().toISOString().slice(0, 10);

  const aiBrief = await generateStructuredJson({
    prompt: `Tenant rights specialist advising ${claimantName} against ${targetName} (Lease ${refCode}, move-out ${incidentDate}) under ${regime} to recover ${claimAmountText}. Return JSON with escalationSummary (3 sentences) and tacticalTips (4 sharp tips).`,
    schema: { type: 'object', properties: { escalationSummary: { type: 'string' }, tacticalTips: { type: 'array', items: { type: 'string' } } }, required: ['escalationSummary', 'tacticalTips'] },
  });

  const summary = aiBrief?.escalationSummary || `Send this formal 7-day statutory demand via Email + WhatsApp + Certified Mail/RPAD citing ${regime}; 80%+ of landlords settle immediately once they see documented move-out timestamps and statutory ${isIndia ? 'interest + legal cost' : '2x–3x treble damage'} exposure.`;
  const tips = aiBrief?.tacticalTips?.length ? aiBrief.tacticalTips : [
    'Never accept a partial refund marked "full and final settlement" — explicitly write "accepted under protest, balance reserved."',
    'Demand actual GST/vendor invoices and before/after photos for every rupee/dollar deducted.',
    'Cite the exact statutory day-count deadline — courts enforce deposit return deadlines strictly.',
    'Include your bank UPI/NEFT or Zelle/mailing address directly in the letter to remove all stall excuses.',
  ];

  const documents = [
    {
      id: 'formal-deposit-demand',
      title: '1. Formal 7-Day Statutory Security Deposit Demand Letter',
      filename: 'statutory-security-deposit-demand.md',
      category: 'STEP 1 — FORMAL DEMAND',
      content: `# Formal Statutory Demand for Return of Security Deposit
**Date:** ${today} | **Tenant:** ${claimantName} | **Landlord / Manager:** ${targetName} | **Property / Lease Ref:** ${refCode} | **Move-Out Date:** ${incidentDate}
**Governing Law:** ${isIndia ? 'Model Tenancy Act, 2021 (Section 11), Indian Contract Act, 1872 & Consumer Protection Act, 2019' : 'State Security Deposit Statute (' + regime + ') — Statutory Return Deadline & Treble/Double Damages'}

Dear ${targetName},
1. **Handover & Deposit:** Vacant possession and keys were returned on ${incidentDate}. My refundable security deposit (${claimAmountText}) remains wrongfully withheld.
2. **Invalid Deductions Rejected:** Any blanket deduction for repainting, routine cleaning, or ordinary wear-and-tear—or any deduction unsupported by itemized third-party receipts—is legally invalid.
3. **7-Day Final Deadline:** Remit full refund within **7 calendar days** of this notice. Failing timely payment, I will file immediately in ${isIndia ? 'the Rent Authority / Civil Summary Suit / e-Daakhil Forum seeking principal + 18% interest + legal costs' : 'Small Claims Court seeking the full deposit PLUS statutory 2x–3x bad-faith damages and filing fees'}.

Sincerely,
${claimantName}`,
    },
    {
      id: 'wear-and-tear-rebuttal',
      title: '2. Line-by-Line Normal Wear-and-Tear Deduction Rebuttal Matrix',
      filename: 'wear-and-tear-rebuttal.md',
      category: 'DEDUCTION REBUTTAL',
      content: `# Rebuttal to Illegal "Painting, Cleaning & Wear-and-Tear" Deductions
**Ref:** ${refCode} | **Tenant:** ${claimantName}

${summary}

## Tactical Playbook
${tips.map((t, i) => `${i + 1}. ${t}`).join('\n')}

| Common Landlord Deduction | Legal Reality | Copy-Paste Rebuttal |
|---|---|---|
| Full flat repainting (1 month rent) | **Ordinary wear & tear** after 11+ months | "Paint depreciation is ordinary wear-and-tear; supply itemized GST painter invoice & move-in baseline photos." |
| Deep cleaning / broom-clean | **Unlawful** if vacated reasonably clean | "Move-out video confirms broom-clean handover; blanket cleaning fee rejected." |
| Unitemized "Misc Repairs" | **Void** without actual vendor receipts | "Lump-sum estimates without paid third-party bills are disallowed under statute." |`,
    },
    {
      id: 'small-claims-filing-script',
      title: '3. Small Claims Court / India Rent Authority & e-Daakhil Filing Script',
      filename: 'small-claims-filing-script.md',
      category: 'COURT / AUTHORITY FILING',
      content: `# Statement of Claim — Wrongful Retention of Security Deposit
**Claimant:** ${claimantName} | **Defendant:** ${targetName} | **Property Ref:** ${refCode} | **Amount Claimed:** ${claimAmountText}

"Defendant wrongfully withheld Claimant's refundable security deposit following vacant handover on ${incidentDate}, failed to deliver lawful itemized receipts within the statutory deadline under ${regime}, and ignored Claimant's formal written demand served on ${today}. Claimant seeks judgment for full deposit refund plus statutory ${isIndia ? 'interest and costs' : '2x–3x statutory bad-faith damages and court costs'}."`,
    },
    {
      id: 'whatsapp-certified-script',
      title: '4. High-Conversion WhatsApp & Certified Mail Final Settlement Script',
      filename: 'whatsapp-final-notice-script.md',
      category: 'FAST SETTLEMENT',
      content: `# WhatsApp / Email Follow-Up (Day 4 Before Filing)
> "Hi ${targetName}, following up on my formal security deposit demand sent ${today} for ${refCode}. I have my timestamped move-out walkthrough video, rent receipts, and handover messages bundled for filing. Happy to close this amicably if the full deposit is transferred within 72 hours — otherwise I will proceed with formal statutory filing on Day 8. Please confirm transfer details."`,
    },
    {
      id: 'moveout-evidence-checklist',
      title: '5. Move-Out Walkthrough, Key-Handover & Utility Evidence Checklist',
      filename: 'moveout-evidence-checklist.md',
      category: 'EVIDENCE PACK',
      content: `# DepositBack Court-Ready Evidence Packet — ${refCode}
1. **Signed Lease / Rent Agreement** highlighting the security deposit clause.
2. **Deposit Transfer Proof** (UPI/NEFT/Zelle/Check receipt showing original payment).
3. **Timestamped Move-Out Video & Photos** of walls, appliances, floors, and meter readings on ${incidentDate}.
4. **Key Handover & Forwarding Address Proof** (WhatsApp/email confirmation).
5. **Copy of Step 1 Demand Letter + Delivery Proof** (RPAD / USPS Certified Mail tracking).`,
    },
  ];

  return { pack: { escalationSummary: summary, tacticalTips: tips, documents }, unlockPrice, currency, engineUsed: aiBrief ? 'GEMINI_35_FLASH_LITE_PLUS_DEPOSITBACK' : 'STATUTORY_DEPOSITBACK_ENGINE' };
}
