import { z } from 'zod';

const BEEHIIV_API_BASE = 'https://api.beehiiv.com/v2';

export const subscribeSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  source: z.string().trim().max(50).optional(),
  // Honeypot: real visitors never see or fill this field.
  website: z.string().optional(),
});

export type SubscribeInput = z.infer<typeof subscribeSchema>;

export type SubscribeResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

interface BeehiivConfig {
  apiKey: string;
  publicationId: string;
}

export function getBeehiivConfig(
  env: Record<string, string | undefined> = process.env,
): BeehiivConfig | null {
  const apiKey = env.BEEHIIV_API_KEY?.trim();
  const publicationId = env.BEEHIIV_PUBLICATION_ID?.trim();
  if (!apiKey || !publicationId) return null;
  return { apiKey, publicationId };
}

/**
 * Adds an email to the beehiiv publication. Runs server-side only so the
 * API key never reaches the browser.
 */
export async function subscribeToBeehiiv(
  input: { email: string; source?: string; referringSite?: string },
  config: BeehiivConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SubscribeResult> {
  const url = `${BEEHIIV_API_BASE}/publications/${encodeURIComponent(config.publicationId)}/subscriptions`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: input.email,
        reactivate_existing: false,
        send_welcome_email: true,
        utm_source: 'scsc-website',
        utm_medium: input.source ?? 'signup-form',
        ...(input.referringSite ? { referring_site: input.referringSite } : {}),
      }),
    });
  } catch {
    return { ok: false, status: 502, error: 'Could not reach the newsletter service.' };
  }

  if (res.ok) return { ok: true };

  if (res.status === 400 || res.status === 422) {
    return { ok: false, status: 400, error: 'That email address was not accepted.' };
  }
  if (res.status === 429) {
    return { ok: false, status: 429, error: 'Too many sign-ups right now. Please try again in a minute.' };
  }
  console.error(`beehiiv subscribe failed with status ${res.status}`);
  return { ok: false, status: 502, error: 'Something went wrong. Please try again.' };
}
