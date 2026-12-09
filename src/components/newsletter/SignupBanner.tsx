'use client';

import { useState } from 'react';

interface SignupBannerProps {
  variant?: 'inline' | 'sticky';
}

export default function SignupBanner({ variant = 'inline' }: SignupBannerProps) {
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, website, source: `banner-${variant}` }),
      });
      if (res.ok) {
        setSubmitted(true);
        setEmail('');
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? 'Something went wrong. Please try again.');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const honeypot = (
    <input
      type="text"
      name="website"
      value={website}
      onChange={(e) => setWebsite(e.target.value)}
      tabIndex={-1}
      autoComplete="off"
      aria-hidden="true"
      className="hidden"
    />
  );

  if (variant === 'sticky') {
    return (
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-navy px-4 py-3 shadow-lg">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-3 sm:flex-row sm:justify-between">
          <p className="text-sm font-medium text-white">
            Get the best LA sports events in your inbox every week.
          </p>
          {submitted ? (
            <span className="text-sm font-medium text-live-green">
              You&apos;re in! Check your email.
            </span>
          ) : (
            <form onSubmit={handleSubmit} className="flex gap-2">
              {honeypot}
              <input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-56 rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white placeholder:text-white/50 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
              />
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-burnt-orange px-4 py-1.5 disabled:opacity-60 text-sm font-semibold text-white transition-colors hover:bg-burnt-orange-dark"
              >
                {submitting ? 'Subscribing…' : 'Subscribe'}
              </button>
            </form>
          )}
        </div>
        {error && <p className="mt-2 text-center text-xs text-red-300">{error}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-navy p-6 sm:p-8">
      <div className="mx-auto max-w-xl text-center">
        <h3 className="font-display text-xl tracking-wide text-white uppercase sm:text-2xl">
          Never Miss a Game
        </h3>
        <p className="mt-2 text-sm text-white/70">
          Get the best LA sports events in your inbox every week. Pro to prep — we&apos;ve got you covered.
        </p>
        {submitted ? (
          <div className="mt-4 rounded-md bg-live-green/20 py-3 text-sm font-medium text-live-green">
            You&apos;re subscribed! Check your email for confirmation.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex gap-2 sm:mx-auto sm:max-w-md">
            {honeypot}
            <input
              type="email"
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="min-w-0 flex-1 rounded-md border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/50 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-burnt-orange px-6 py-2.5 disabled:opacity-60 text-sm font-semibold text-white transition-colors hover:bg-burnt-orange-dark"
            >
              {submitting ? 'Subscribing…' : 'Subscribe'}
            </button>
          </form>
        )}
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        <p className="mt-3 text-xs text-white/40">
          Free. Unsubscribe anytime. No spam, just sports.
        </p>
      </div>
    </div>
  );
}
