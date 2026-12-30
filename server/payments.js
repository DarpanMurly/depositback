import crypto from 'node:crypto';

function cleanEnv(val) {
  return String(val || '').trim().replace(/^["']|["']$/g, '').trim();
}

export function getPaymentCapabilities() {
  const rzpId = cleanEnv(process.env.RAZORPAY_KEY_ID);
  const rzpSecret = cleanEnv(process.env.RAZORPAY_KEY_SECRET);
  const stripeKey = cleanEnv(process.env.STRIPE_SECRET_KEY);
  const dodoKey = cleanEnv(process.env.DODO_PAYMENTS_API_KEY);
  const paypalId = cleanEnv(process.env.PAYPAL_CLIENT_ID);
  const paypalSecret = cleanEnv(process.env.PAYPAL_CLIENT_SECRET);
  const hasRazorpay = Boolean(rzpId && rzpSecret);
  const isStripeLive = stripeKey.startsWith('sk_live_') || stripeKey.startsWith('rk_live_');
  const isDodoTest = dodoKey.startsWith('dodo_test_') || cleanEnv(process.env.DODO_ENV) === 'test';
  const isPayPalSandbox = cleanEnv(process.env.PAYPAL_ENV).toLowerCase() === 'sandbox';
  const isProd = process.env.NODE_ENV === 'production';
  const hasPayPal = Boolean(paypalId && paypalSecret) && (!isProd || !isPayPalSandbox || !hasRazorpay);
  const hasStripe = Boolean(stripeKey) && (!isProd || isStripeLive || !hasRazorpay);
  const hasDodo = Boolean(dodoKey) && (!isProd || !isDodoTest || !hasRazorpay);
  return { hasRazorpay, hasPayPal, hasDodo, hasStripe };
}

export function selectProviderForCurrency(currency) {
  const { hasRazorpay, hasPayPal, hasDodo, hasStripe } = getPaymentCapabilities();
  if (currency === 'INR' && hasRazorpay) return 'RAZORPAY';
  if (currency === 'USD' && hasPayPal) return 'PAYPAL';
  if (currency === 'USD' && hasDodo) return 'DODO';
  if (currency === 'USD' && hasStripe) return 'STRIPE';
  if (hasRazorpay) return 'RAZORPAY';
  if (hasPayPal) return 'PAYPAL';
  if (hasDodo) return 'DODO';
  if (hasStripe) return 'STRIPE';
  return 'SANDBOX';
}

export function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  const cleanSecret = cleanEnv(secret);
  if (!orderId || !paymentId || !signature || !cleanSecret) return false;
  const expected = crypto.createHmac('sha256', cleanSecret).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature).trim(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createRazorpayOrder({ amount, currency, packId, title }) {
  const keyId = cleanEnv(process.env.RAZORPAY_KEY_ID);
  const keySecret = cleanEnv(process.env.RAZORPAY_KEY_SECRET);
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  async function postOrder(orderAmount, orderCurrency) {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: Math.round(Number(orderAmount) * 100),
        currency: orderCurrency,
        receipt: String(packId).slice(0, 40),
        notes: { pack_id: packId, title: String(title || '').slice(0, 120), requested_currency: currency || 'INR' },
      }),
    });
    const data = await res.json();
    return { ok: res.ok && Boolean(data?.id), data };
  }
  const reqCurrency = currency || 'INR';
  let chargedAmount = Number(amount);
  let finalCurrency = reqCurrency;
  let attempt = await postOrder(chargedAmount, finalCurrency);
  if (!attempt.ok && reqCurrency !== 'INR') {
    chargedAmount = Math.round(Number(amount) * (Number(process.env.USD_TO_INR_RATE) || 85));
    finalCurrency = 'INR';
    attempt = await postOrder(chargedAmount, finalCurrency);
  }
  if (!attempt.ok) throw new Error(attempt.data?.error?.description || 'Failed to create Razorpay order.');
  return {
    provider: 'RAZORPAY',
    orderId: attempt.data.id,
    amountInSubunits: attempt.data.amount,
    chargedAmount,
    currency: finalCurrency,
    razorpayKeyId: keyId,
  };
}

function getPayPalBaseUrl() {
  return cleanEnv(process.env.PAYPAL_ENV).toLowerCase() === 'sandbox'
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
}

async function getPayPalAccessToken() {
  const clientId = cleanEnv(process.env.PAYPAL_CLIENT_ID);
  const clientSecret = cleanEnv(process.env.PAYPAL_CLIENT_SECRET);
  if (!clientId || !clientSecret) throw new Error('PayPal credentials are not configured.');
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${getPayPalBaseUrl()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) throw new Error(data?.error_description || data?.message || 'PayPal auth failed.');
  return data.access_token;
}

export async function createPayPalCheckoutOrder({ amount, currency = 'USD', entityId, returnParam = 'unlock_pack', title, originUrl }) {
  const accessToken = await getPayPalAccessToken();
  const cleanOrigin = (originUrl || 'http://localhost:5190').replace(/\/$/, '');
  const res = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: String(entityId).slice(0, 64),
        custom_id: String(entityId).slice(0, 127),
        description: String(title || 'DepositBack Security Deposit Recovery Pack').slice(0, 127),
        amount: { currency_code: String(currency || 'USD').toUpperCase(), value: Number(amount).toFixed(2) },
      }],
      application_context: {
        brand_name: 'FinRights Suite',
        landing_page: 'BILLING',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
        return_url: `${cleanOrigin}/?paypal_return=1&${returnParam}=${encodeURIComponent(entityId)}`,
        cancel_url: `${cleanOrigin}/?payment_cancelled=1`,
      },
    }),
  });
  const data = await res.json();
  const approveLink = Array.isArray(data?.links)
    ? data.links.find((l) => l.rel === 'approve' || l.rel === 'payer-action')?.href
    : null;
  if (!res.ok || !data?.id || !approveLink) {
    throw new Error(data?.details?.[0]?.description || data?.message || 'Failed to create PayPal order.');
  }
  return { provider: 'PAYPAL', orderId: data.id, checkoutUrl: approveLink };
}

export async function captureAndVerifyPayPalOrder({ orderId, expectedEntityId }) {
  if (!orderId) return { ok: false, reason: 'Missing PayPal order ID' };
  let accessToken;
  try { accessToken = await getPayPalAccessToken(); } catch (err) { return { ok: false, reason: err?.message || 'PayPal auth failed' }; }
  const baseUrl = getPayPalBaseUrl();
  let res = await fetch(`${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
  });
  let data = await res.json();
  if (!res.ok && data?.details?.some((d) => d.issue === 'ORDER_ALREADY_CAPTURED')) {
    res = await fetch(`${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    data = await res.json();
  }
  if (!res.ok) return { ok: false, reason: data?.details?.[0]?.description || data?.message || 'PayPal capture failed' };
  const unit = data?.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const status = String(capture?.status || data?.status || '').toUpperCase();
  if (status !== 'COMPLETED') return { ok: false, reason: `PayPal payment status is ${status || 'unknown'}` };
  const customId = capture?.custom_id || unit?.custom_id || unit?.reference_id;
  if (customId && expectedEntityId && String(customId) !== String(expectedEntityId)) {
    return { ok: false, reason: 'PayPal order entity mismatch' };
  }
  return { ok: true, paymentRef: capture?.id || data.id || orderId };
}

function getDodoBaseUrl(apiKey) {
  const isTest = apiKey.startsWith('dodo_test_') || cleanEnv(process.env.DODO_ENV) === 'test';
  return isTest ? 'https://test.dodopayments.com' : 'https://live.dodopayments.com';
}

export async function createDodoCheckoutSession({ amount, currency = 'USD', entityId, returnParam = 'unlock_pack', title, originUrl, email }) {
  const apiKey = cleanEnv(process.env.DODO_PAYMENTS_API_KEY);
  const productId = cleanEnv(process.env.DODO_PRODUCT_ID) || 'pdt_0Nv9l7ydyevl2PccrUiLo';
  if (!apiKey) throw new Error('DODO_PAYMENTS_API_KEY is not configured.');
  const cleanOrigin = (originUrl || 'http://localhost:5190').replace(/\/$/, '');
  const body = {
    product_cart: [{ product_id: productId, quantity: 1, amount: Math.round(Number(amount) * 100) }],
    return_url: `${cleanOrigin}/?dodo_return=1&${returnParam}=${encodeURIComponent(entityId)}`,
    metadata: { entity_id: String(entityId), title: String(title || '').slice(0, 120), requested_currency: String(currency || 'USD') },
  };
  if (email) body.customer = { email: String(email).trim() };
  const res = await fetch(`${getDodoBaseUrl(apiKey)}/checkouts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data?.checkout_url) throw new Error(data?.message || 'Failed to create Dodo checkout session.');
  return { provider: 'DODO', orderId: data.session_id || `dodo_${crypto.randomBytes(6).toString('hex')}`, checkoutUrl: data.checkout_url };
}

export async function verifyDodoPayment({ paymentId, expectedEntityId }) {
  const apiKey = cleanEnv(process.env.DODO_PAYMENTS_API_KEY);
  if (!apiKey || !paymentId) return { ok: false, reason: 'Missing Dodo payment ID or API key' };
  const res = await fetch(`${getDodoBaseUrl(apiKey)}/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
  });
  const data = await res.json();
  if (!res.ok) return { ok: false, reason: data?.message || 'Dodo verification failed' };
  const status = String(data.status || '').toLowerCase();
  if (!['succeeded', 'paid', 'completed'].includes(status)) return { ok: false, reason: `Dodo status is ${data.status || 'unknown'}` };
  if (data.metadata?.entity_id && expectedEntityId && String(data.metadata.entity_id) !== String(expectedEntityId)) return { ok: false, reason: 'Dodo entity mismatch' };
  return { ok: true, paymentRef: data.payment_id || paymentId };
}

export async function createStripeCheckoutSession({ amount, currency, packId, title, originUrl }) {
  const secretKey = cleanEnv(process.env.STRIPE_SECRET_KEY);
  const cleanOrigin = (originUrl || 'http://localhost:5190').replace(/\/$/, '');
  const form = new URLSearchParams();
  form.append('mode', 'payment');
  form.append('success_url', `${cleanOrigin}/?stripe_session_id={CHECKOUT_SESSION_ID}&unlock_pack=${encodeURIComponent(packId)}`);
  form.append('cancel_url', `${cleanOrigin}/?payment_cancelled=1`);
  form.append('line_items[0][price_data][currency]', (currency || 'USD').toLowerCase());
  form.append('line_items[0][price_data][unit_amount]', String(Math.round(Number(amount) * 100)));
  form.append('line_items[0][price_data][product_data][name]', `DepositBack Security Deposit Recovery Pack — ${String(title || '').slice(0, 65)}`);
  form.append('line_items[0][quantity]', '1');
  form.append('metadata[pack_id]', packId);
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  const data = await res.json();
  if (!res.ok || !data?.id || !data?.url) throw new Error(data?.error?.message || 'Failed to create Stripe session.');
  return { provider: 'STRIPE', orderId: data.id, checkoutUrl: data.url };
}

export async function verifyStripeCheckoutSession({ sessionId, expectedPackId }) {
  const secretKey = cleanEnv(process.env.STRIPE_SECRET_KEY);
  if (!secretKey || !sessionId) return { ok: false, reason: 'Missing Stripe session ID' };
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const data = await res.json();
  if (!res.ok) return { ok: false, reason: data?.error?.message || 'Stripe verification failed' };
  if (data.payment_status !== 'paid') return { ok: false, reason: `Payment status is ${data.payment_status}` };
  if (data.metadata?.pack_id && data.metadata.pack_id !== expectedPackId) return { ok: false, reason: 'Session pack mismatch' };
  return { ok: true, paymentRef: data.payment_intent || data.id };
}
