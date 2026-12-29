const SUPABASE_URL = 'https://jxjnctkssiqwwadblfsj.supabase.co';

function json(message, status = 200) {
  return Response.json(typeof message === 'string' ? { message } : message, {
    status,
    headers: { 'Cache-Control': 'private, no-store' }
  });
}

export async function onRequestPost({ request }) {
  const authorization = request.headers.get('Authorization');
  const apiKey = request.headers.get('apikey');
  if (!authorization?.startsWith('Bearer ') || !apiKey) {
    return json('Sign in again to continue.', 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json('Invalid exam request.', 400);
  }

  const action = body?.action;
  if (action !== 'start' && action !== 'submit') {
    return json('Invalid exam request.', 400);
  }

  const rpc = action === 'start' ? 'jis_cbt_start' : 'jis_cbt_submit';
  const payload = action === 'start'
    ? { p_subject_id: body.subjectId }
    : { p_paper_id: body.paperId, p_answers: body.answers };

  try {
    const upstream = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        apikey: apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000)
    });

    if (upstream.ok) {
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' }
      });
    }

    const error = await upstream.json().catch(() => null);
    if (upstream.status === 401) return json('Sign in again to continue.', 401);
    if (error?.code === '42501') return json('A student account is required.', 403);
    if (error?.code === 'P0001' && action === 'start') {
      return json('This exam is unavailable because an answer key is missing. Contact JIS Consult Hub for help.', 409);
    }
    if (error?.code === 'P0002') return json('This exam could not be found. Open the subject again.', 404);
    if (upstream.status === 400) return json('The exam request could not be accepted.', 400);
  } catch {
    // Do not expose upstream details or student data to the browser.
  }

  return json('The exam service is temporarily unavailable. Please try again.', 502);
}

export async function onRequest({ request }) {
  if (request.method !== 'POST') {
    return new Response(null, {
      status: 405,
      headers: { Allow: 'POST', 'Cache-Control': 'private, no-store' }
    });
  }
  return onRequestPost({ request });
}
