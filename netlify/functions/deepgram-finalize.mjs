// netlify/functions/deepgram-finalize.mjs
function parseKeyterms(value) {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item).trim())
      .filter(Boolean)
      .slice(0, 100);
  } catch {
    return [];
  }
}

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

  const audioBuffer = await req.arrayBuffer();

  if (!audioBuffer.byteLength) {
    return new Response(JSON.stringify({ error: 'Audio payload was empty.' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  const model = req.headers.get('x-model') || 'nova-3';
  const language = req.headers.get('x-language') || 'en';
  const keyterms = parseKeyterms(req.headers.get('x-keyterms'));
  const contentType = req.headers.get('content-type') || 'application/octet-stream';

  const params = new URLSearchParams({
    model,
    language,
    smart_format: 'true',
    numerals: 'true',
    punctuate: 'false',
  });

  keyterms.forEach((term) => {
    params.append('keyterm', term);
  });

  const response = await fetch(`https://api.deepgram.com/v1/listen?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': contentType,
    },
    body: audioBuffer,
  });

  const text = await response.text();

  if (!response.ok) {
    return new Response(text, {
      status: response.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  }

  let parsed;

  try {
    parsed = JSON.parse(text);
  } catch {
    return new Response(JSON.stringify({ error: 'Deepgram returned invalid JSON.' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  const alternative = parsed?.results?.channels?.[0]?.alternatives?.[0] ?? {};

  return new Response(
    JSON.stringify({
      transcript: alternative.transcript || '',
      confidence: typeof alternative.confidence === 'number' ? alternative.confidence : null,
      provider: 'deepgram-prerecorded',
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    },
  );
};