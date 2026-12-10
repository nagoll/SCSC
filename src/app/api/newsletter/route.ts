import { NextResponse } from 'next/server';
import { getBeehiivConfig, subscribeSchema, subscribeToBeehiiv } from '@/lib/beehiiv';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }

  // Bots that fill the hidden field get a fake success and are not subscribed.
  if (parsed.data.website) {
    return NextResponse.json({ ok: true });
  }

  const config = getBeehiivConfig();
  if (!config) {
    console.error('BEEHIIV_API_KEY or BEEHIIV_PUBLICATION_ID is not set');
    return NextResponse.json(
      { error: 'Newsletter sign-up is not available yet.' },
      { status: 503 },
    );
  }

  const result = await subscribeToBeehiiv(
    {
      email: parsed.data.email,
      source: parsed.data.source,
      referringSite: request.headers.get('referer') ?? undefined,
    },
    config,
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
