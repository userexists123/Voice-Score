// netlify/functions/deepgram-token.mjs
export default async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  const apiKey = Netlify.env.get('DEEPGRAM_API_KEY');

  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'Missing DEEPGRAM_API_KEY.' }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  let ttlSeconds = 30;

  try {
    const body = await req.json().catch(() => ({}));
    const requested = Number(body?.ttl_seconds);

    if (Number.isFinite(requested) && requested > 0) {
      ttlSeconds = Math.min(Math.max(Math.round(requested), 30), 300);
    }
  } catch {
    ttlSeconds = 30;
  }

  const response = await fetch('https://api.deepgram.com/v1/auth/grant', {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ttl_seconds: ttlSeconds,
    }),
  });

  const text = await response.text();

  return new Response(text, {
    status: response.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
};