/**
 * juco/scraper.js — JuCo schedule scraper for all LA County CCCAA schools
 *
 * CCCAA schools use two main platforms:
 *   1. ArbiterSports/FinalForms — used by many CCC schools
 *   2. School-specific athletic pages (often on Sidearm or custom HTML)
 *
 * Strategy:
 *   - Primary: scrape each school's athletic schedule page
 *   - Fall back to CCCAA conference schedule pages for cross-referencing
 */

const cheerio = require('cheerio');
const { chromium } = require('playwright');
const { fromZonedTime } = require('date-fns-tz');
const { normalizeEvent, inferGender } = require('../../normalize');
const { verifyVenue } = require('../../venue-verify');

// Every LA County CCCAA school runs its athletics site on SIDEARM Sports, on
// a dedicated athletics domain separate from the college's main .edu site —
// each with a "composite" page (SIDEARM's standard all-sports schedule view)
// at "/composite". The previous URLs pointed at the college's main site
// instead of the athletics site, which is why they 403'd, 404'd, or timed
// out outright. Confirmed via web search of each school's current athletics
// site; verify with a workflow_dispatch dry run before relying on this list.
const JUCO_SCHOOLS = [
  {
    id: 'elac',
    name: 'East LA College Huskies',
    scscTeamId: 'elac-huskies',
    scheduleUrl: 'https://www.elacathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'elac-stadium',
    price: 'free',
  },
  {
    id: 'lacc',
    name: 'LA City College Cubs',
    scscTeamId: 'lacc-cubs',
    scheduleUrl: 'https://laccathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'lacc-athletic-field',
    price: 'free',
  },
  {
    id: 'lavc',
    name: 'LA Valley College Monarchs',
    scscTeamId: 'lavc-monarchs',
    scheduleUrl: 'https://www.lavcathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'lavc-athletic-complex',
    price: 'free',
  },
  {
    id: 'lapc',
    name: 'LA Pierce College Brahmas',
    scscTeamId: 'lapc-brahmas',
    scheduleUrl: 'https://www.lapcbrahmas.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'lapc-athletics',
    price: 'free',
  },
  {
    id: 'el-camino',
    name: 'El Camino College Warriors',
    scscTeamId: 'el-camino-warriors',
    scheduleUrl: 'https://eccwarriors.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'el-camino-stadium',
    price: 'free',
  },
  {
    id: 'smc',
    name: 'Santa Monica College Corsairs',
    scscTeamId: 'smc-corsairs',
    scheduleUrl: 'https://www.smccorsairs.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'smc-corsair-field',
    price: 'free',
  },
  {
    id: 'cerritos',
    name: 'Cerritos College Falcons',
    scscTeamId: 'cerritos-falcons',
    scheduleUrl: 'https://www.cerritosfalcons.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'cerritos-college-stadium',
    price: 'free',
  },
  {
    id: 'mt-sac',
    name: 'Mt. SAC Mounties',
    scscTeamId: 'mt-sac-mounties',
    scheduleUrl: 'https://www.mtsacathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'mt-sac-hilmer-lodge',
    price: 'free',
  },
  {
    id: 'pcc',
    name: 'Pasadena City College Lancers',
    scscTeamId: 'pcc-lancers',
    scheduleUrl: 'https://pcclancers.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'pcc-robinson-stadium',
    price: 'free',
  },
  {
    id: 'glendale',
    name: 'Glendale CC Vaqueros',
    scscTeamId: 'glendale-vaqueros',
    scheduleUrl: 'https://www.gccathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'glendale-cc-athletics',
    price: 'free',
  },
  {
    id: 'rio-hondo',
    name: 'Rio Hondo College Roadrunners',
    scscTeamId: 'rio-hondo-roadrunners',
    scheduleUrl: 'https://athletics.riohondo.edu/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'rio-hondo-athletics',
    price: 'free',
  },
  {
    id: 'citrus',
    name: 'Citrus College Owls',
    scscTeamId: 'citrus-owls',
    scheduleUrl: 'https://www.citrusowls.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'citrus-athletics',
    price: 'free',
  },
  {
    id: 'west-la',
    name: 'West LA College Wildcats',
    scscTeamId: 'west-la-wildcats',
    scheduleUrl: 'https://www.westlacollegeathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'west-la-athletics',
    price: 'free',
  },
  {
    id: 'compton',
    name: 'Compton College Tartars',
    scscTeamId: 'compton-tartars',
    scheduleUrl: 'https://comptoncollegeathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'compton-athletics',
    price: 'free',
  },
  {
    id: 'harbor',
    name: 'Harbor College Seahawks',
    scscTeamId: 'harbor-seahawks',
    scheduleUrl: 'https://www.lahcathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'harbor-athletics',
    price: 'free',
  },
  {
    id: 'la-southwest',
    name: 'LA Southwest College Cougars',
    scscTeamId: 'lasw-cougars',
    scheduleUrl: 'https://athletics.lasc.edu/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'la-southwest-athletics',
    price: 'free',
  },
  {
    id: 'lamc',
    name: 'LA Mission College Eagles',
    scscTeamId: 'lamc-eagles',
    scheduleUrl: 'https://www.lamcathletics.com/composite',
    platform: 'sidearm',
    level: 'juco',
    defaultVenueId: 'lamc-athletics',
    price: 'free',
  },
];

/** Lowercase, strip punctuation/extra whitespace so "Mt. SAC" == "mt sac". */
function normalizeTeamName(name) {
  return (name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * The school's own name without the "College"/mascot words, e.g.
 * "Cerritos College Falcons" -> "cerritos", "Mt. SAC Mounties" -> "mt sac".
 */
function schoolKey(school) {
  return normalizeTeamName(school.name)
    .replace(/\bcollege\b/g, ' ')
    .replace(/\s+\S+$/, '')
    .trim();
}

/**
 * SIDEARM participant lists can include the host school itself (and in some
 * sites list it first), so teamNames[0] is not reliably the opponent. Drop
 * any name that is the school and take the first remaining one.
 */
function pickOpponent(teamNames, school) {
  const key = schoolKey(school);
  const others = teamNames.filter(n => {
    const norm = normalizeTeamName(n);
    return !(key && (norm === key || norm.startsWith(`${key} `)));
  });
  return others[0] || 'Opponent';
}

/** Distinguishes same-day events for one school (different sport/opponent). */
function eventIdSuffix(sportRaw, opponent) {
  const slug = s => normalizeTeamName(s).replace(/ /g, '-');
  return [slug(sportRaw), slug(opponent)].filter(Boolean).join('-');
}

/**
 * Combines a "Sun. September 27, 2026" date string and a "9:00 AM PDT" time
 * string (as found on SIDEARM composite-calendar pages) into a UTC ISO
 * string, correctly anchored to Pacific time regardless of the scraping
 * machine's own timezone. Returns null if either piece can't be parsed.
 */
function parsePacificDateTime(dateText, timeText) {
  const dateOnly = (dateText || '').replace(/^\s*\w+\.\s*/, '').trim();
  const timeMatch = (timeText || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!dateOnly || !timeMatch) return null;

  const probe = new Date(`${dateOnly} ${timeMatch[0]}`);
  if (isNaN(probe)) return null;

  const pad = n => String(n).padStart(2, '0');
  const localIso = `${probe.getFullYear()}-${pad(probe.getMonth() + 1)}-${pad(probe.getDate())}T${pad(probe.getHours())}:${pad(probe.getMinutes())}:00`;
  const utc = fromZonedTime(localIso, 'America/Los_Angeles');
  return isNaN(utc) ? null : utc.toISOString();
}

/**
 * Extract games from SIDEARM's actual composite-calendar markup: date
 * groups (.section-event-date) each containing one or more event cards
 * (.event-box), with team names, sport, and time as direct text/attributes.
 * Reverse-engineered from real pages — SIDEARM has no public schema for
 * this, and it doesn't match either of the older strategies below.
 */
function parseSidearmComposite(html, school, start, end) {
  const events = [];
  const $ = cheerio.load(html);

  $('.section-event-date').each((_, dateGroup) => {
    const $group = $(dateGroup);
    const dateText = $group.find('.date-title').first().text().trim();

    $group.find('.event-box').each((__, box) => {
      const $box = $(box);
      const classes = ($box.attr('class') || '').split(/\s+/);
      if (classes.includes('away')) return;

      const timeText = $box.find('.cal-status').first().text().trim();
      const dateTime = parsePacificDateTime(dateText, timeText);
      if (!dateTime) return;
      const gameDate = new Date(dateTime);
      if (gameDate < start || gameDate > end) return;

      const sportRaw = $box.find('.list-event-sport .sport').first().text().trim() || 'other';

      const teamNames = $box.find('.list-events-participants .team-name')
        .map((___, el) => $(el).attr('title')?.trim()).get()
        .filter(Boolean);
      const opponent = pickOpponent(teamNames, school);

      const isNeutral = classes.includes('neutral');
      const neutralSiteName = isNeutral
        ? $box.find('.neutral-site').first().text().trim() || null
        : null;

      const verification = verifyVenue({
        scrapedVenueName: neutralSiteName,
        defaultVenueId: school.defaultVenueId,
        isNeutralSiteFlag: isNeutral,
      });

      if (verification.excluded) {
        console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
        return;
      }

      events.push(normalizeEvent({
        homeTeamId: school.scscTeamId,
        idSuffix: eventIdSuffix(sportRaw, opponent),
        awayTeamId: null,
        sport: sportRaw,
        level: school.level,
        gender: inferGender(sportRaw, null),
        dateTime,
        endTime: null,
        venueId: verification.venueId,
        venueSourceName: verification.venueSourceName,
        venueConfidence: verification.venueConfidence,
        isNeutralSite: verification.isNeutralSite,
        eventName: `${opponent} at ${school.name}`,
        ticketUrl: school.ticketUrl || null,
        price: school.price,
        conference: null,
        league: null,
        source: `juco-scraper:${school.id}`,
      }));
    });
  });

  return events;
}

/**
 * Extract games from SIDEARM's calendar-grid composite variant: a month
 * grid of <td class="cal-day"> cells, each holding a <ul> of
 * .cal-event-item entries. The cell's date comes from the aria-label on
 * its "show more" link (e.g. "Show events for Tue Sep 01 ... 2026") since
 * there's no per-event date field — only a per-event time (or "Final" for
 * past games, which naturally fails to parse as a time and gets skipped).
 */
function parseSidearmCalendarGrid(html, school, start, end) {
  const events = [];
  const $ = cheerio.load(html);

  $('.cal-day').each((_, dayCell) => {
    const $day = $(dayCell);
    const ariaLabel = $day.find('.cal-show-more a[aria-label]').first().attr('aria-label') || '';
    const dateMatch = ariaLabel.match(/([A-Za-z]{3})\s+(\d{1,2})\s+[\d:]+\s+\S+\s+(\d{4})/);
    if (!dateMatch) return;
    const dateText = `${dateMatch[1]} ${dateMatch[2]}, ${dateMatch[3]}`;

    $day.find('.cal-event-item').each((__, item) => {
      const $item = $(item);
      const timeText = $item.find('.cal-status').first().text().trim();
      const dateTime = parsePacificDateTime(dateText, timeText);
      if (!dateTime) return;
      const gameDate = new Date(dateTime);
      if (gameDate < start || gameDate > end) return;

      const $teamName = $item.find('.cal-event-team-name').first();
      const isAway = $teamName.find('.va').first().text().trim().toLowerCase() === 'at';
      if (isAway) return;

      const sportRaw = $item.find('.cal-sport .sport').first().text().trim() || 'other';
      const opponent = $teamName.attr('title')?.trim() || 'Opponent';

      const neutralSiteName = $item.find('.cal-neutral-site').first().text().trim() || null;
      const isNeutral = Boolean(neutralSiteName);

      const verification = verifyVenue({
        scrapedVenueName: neutralSiteName,
        defaultVenueId: school.defaultVenueId,
        isNeutralSiteFlag: isNeutral,
      });

      if (verification.excluded) {
        console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
        return;
      }

      events.push(normalizeEvent({
        homeTeamId: school.scscTeamId,
        idSuffix: eventIdSuffix(sportRaw, opponent),
        awayTeamId: null,
        sport: sportRaw,
        level: school.level,
        gender: inferGender(sportRaw, null),
        dateTime,
        endTime: null,
        venueId: verification.venueId,
        venueSourceName: verification.venueSourceName,
        venueConfidence: verification.venueConfidence,
        isNeutralSite: verification.isNeutralSite,
        eventName: `${opponent} at ${school.name}`,
        ticketUrl: school.ticketUrl || null,
        price: school.price,
        conference: null,
        league: null,
        source: `juco-scraper:${school.id}`,
      }));
    });
  });

  return events;
}

/**
 * Extract games from SIDEARM's older PrestoSports "schedule grid" variant
 * (schedule.grid.plugin.js): a .date-panel per day with .event-box entries.
 * The composite page only server-renders the currently active date tab —
 * other days load via AJAX on click, which this scraper doesn't follow — so
 * schools on this variant only yield whatever game falls on that one active
 * day per run. Acceptable given the daily refresh cadence; a full crawl of
 * every date tab would add real complexity for a variant only two schools use.
 */
function parseSidearmScheduleGrid(html, school, start, end) {
  const events = [];
  const $ = cheerio.load(html);

  $('.date-panel').each((_, panel) => {
    const $panel = $(panel);
    const dateText = $panel.find('.month-title').first().text().trim();

    $panel.find('.event-box').each((__, box) => {
      const $box = $(box);
      const classes = ($box.attr('class') || '').split(/\s+/);
      if (classes.includes('event-box-away')) return;
      // Newer markup marks away games only with "at" before the host's name.
      const $host = $box.find('.team-name').filter((___, el) => $(el).find('.va').text().trim().toLowerCase() === 'at').first();
      if ($host.length && pickOpponent([$host.attr('title') || ''], school) !== 'Opponent') return;

      const timeText = $box.find('.status').first().text().trim();
      const dateTime = parsePacificDateTime(dateText, timeText);
      if (!dateTime) return;
      const gameDate = new Date(dateTime);
      if (gameDate < start || gameDate > end) return;

      const sportRaw = $box.find('.sport').first().text().trim() || 'other';

      const teamNames = $box.find('.team-name')
        .map((___, el) => $(el).attr('title')?.trim()).get()
        .filter(Boolean);
      const opponent = pickOpponent(teamNames, school);

      const verification = verifyVenue({
        scrapedVenueName: null,
        defaultVenueId: school.defaultVenueId,
      });

      if (verification.excluded) {
        console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
        return;
      }

      events.push(normalizeEvent({
        homeTeamId: school.scscTeamId,
        idSuffix: eventIdSuffix(sportRaw, opponent),
        awayTeamId: null,
        sport: sportRaw,
        level: school.level,
        gender: inferGender(sportRaw, null),
        dateTime,
        endTime: null,
        venueId: verification.venueId,
        venueSourceName: verification.venueSourceName,
        venueConfidence: verification.venueConfidence,
        isNeutralSite: verification.isNeutralSite,
        eventName: `${opponent} at ${school.name}`,
        ticketUrl: school.ticketUrl || null,
        price: school.price,
        conference: null,
        league: null,
        source: `juco-scraper:${school.id}`,
      }));
    });
  });

  return events;
}

const bareHost = url => new URL(url).hostname.replace(/^www\./, '');

/** The words a school's own site uses for it: its key ("cerritos") and mascot ("falcons"). */
function schoolNames(school) {
  return school.pageNames || [schoolKey(school), normalizeTeamName(school.name).split(' ').pop()];
}

/**
 * Confirms the browser ended up on this school's own composite schedule, not
 * a redirect to the college's main site, a parked domain or another school.
 * Returns a reason string when it did not, or null when the page checks out.
 */
function wrongPageReason(school, finalUrl, html) {
  const expected = [].concat(school.scheduleUrl).map(bareHost);
  const host = bareHost(finalUrl);
  if (!expected.includes(host)) return `landed on ${host}, expected ${expected[0]}`;
  if (!/composite|calendar/i.test(new URL(finalUrl).pathname)) return `landed on ${new URL(finalUrl).pathname}, not the composite schedule`;
  const $ = cheerio.load(html);
  // Sites spell out "Los Angeles" where our names say "LA".
  const identity = normalizeTeamName([
    $('title').first().text(),
    $('meta[property="og:site_name"]').attr('content'),
    $('meta[property="og:title"]').attr('content'),
  ].filter(Boolean).join(' ')).replace(/\blos angeles\b/g, 'la');
  if (!schoolNames(school).some(n => n && identity.includes(n))) return `page title "${$('title').first().text().trim()}" doesn't name the school`;
  return null;
}

/** Fetches a site-relative URL from inside the loaded page (with its cookies). */
function fetchInPage(page, path) {
  return page.evaluate(async url => {
    const r = await fetch(url);
    return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() };
  }, path);
}

/**
 * These JuCo sites run PrestoSports, whose composite page shows only the
 * next day with games. Its iCal feed (/composite?print=ical) lists every
 * game the site has, back to its first season, so this is one request per
 * school. SUMMARY reads "(Men's Soccer) Cerritos at Rio Hondo (3-0)" or
 * "(Women's Volleyball) Citrus vs. Cerritos".
 */
function parsePrestoIcs(text, school, start, end) {
  const vevents = [];
  let cur = null;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT' && cur) { vevents.push(cur); cur = null; }
    else if (cur) {
      const m = line.match(/^([A-Z-]+)(;[^:]*)?:(.*)$/);
      if (m) cur[m[1]] = { params: m[2] || '', value: m[3].replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1') };
    }
  }

  const games = vevents.map(v => {
    const m = (v.SUMMARY?.value || '').match(/^\(([^)]+)\)\s+(.+?)\s+(at|vs\.?)\s+(.+?)(?:\s+\([^)]*\))?$/i);
    return m && { v, sportRaw: m[1], first: m[2].trim(), second: m[4].trim() };
  }).filter(Boolean);

  // The school is in every game, so its feed name ("Los Angeles City",
  // "Mt. San Antonio") is the most frequent team name.
  const counts = new Map();
  for (const g of games) for (const n of [g.first, g.second]) counts.set(n, (counts.get(n) || 0) + 1);
  const self = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const events = [];
  for (const { v, sportRaw, first, second } of games) {
    if (/CANCEL/i.test(v.STATUS?.value || '') || /\b(cancel+ed|postponed)\b/i.test(v.DESCRIPTION?.value || '')) continue;
    // Presto lists the home team second either way ("Visitor at Home",
    // "Visitor vs. Home"); a tournament game the school plays elsewhere
    // lists it first.
    if (second !== self) continue;
    const opponent = first;
    const dt = v.DTSTART;
    if (!dt || /VALUE=DATE(?!-)/.test(dt.params)) continue;
    const t = dt.value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
    if (!t) continue;
    const iso = `${t[1]}-${t[2]}-${t[3]}T${t[4]}:${t[5]}:${t[6]}`;
    const gameDate = t[7] ? new Date(`${iso}Z`) : fromZonedTime(iso, 'America/Los_Angeles');
    if (isNaN(gameDate) || gameDate < start || gameDate > end) continue;

    const verification = verifyVenue({ scrapedVenueName: v.LOCATION?.value || null, defaultVenueId: school.defaultVenueId });
    if (verification.excluded) {
      console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
      continue;
    }
    events.push(normalizeEvent({
      homeTeamId: school.scscTeamId,
      idSuffix: eventIdSuffix(sportRaw, opponent),
      awayTeamId: null,
      sport: sportRaw,
      level: school.level,
      gender: inferGender(sportRaw, null),
      dateTime: gameDate.toISOString(),
      endTime: null,
      venueId: verification.venueId,
      venueSourceName: verification.venueSourceName,
      venueConfidence: verification.venueConfidence,
      isNeutralSite: verification.isNeutralSite,
      eventName: `${opponent} at ${school.name}`,
      ticketUrl: school.ticketUrl || null,
      price: school.price,
      conference: null,
      league: null,
      source: `juco-scraper:${school.id}`,
    }));
  }
  return events;
}

/** Reads the composite iCal feed from inside the loaded page; null when the site doesn't serve one. */
const ICS_ATTEMPTS = 2;
const ICS_RETRY_DELAY_MS = 5000;

async function fetchPrestoIcs(page, school, start, end) {
  const url = new URL(page.url());
  url.search = '?print=ical';
  const res = await fetchInPage(page, url.pathname + url.search);
  if (!res.body.includes('BEGIN:VCALENDAR')) {
    console.warn(`[${school.id}] iCal feed: HTTP ${res.status} ${res.type.split(';')[0]} ${res.body.slice(0, 200).replace(/\s+/g, ' ')}`);
    return null;
  }
  return parsePrestoIcs(res.body, school, start, end);
}

/**
 * Extract games from a Sidearm Sports page (same logic as college scraper).
 */
async function parseSidearmJuco(html, school, start, end) {
  const composite = parseSidearmComposite(html, school, start, end);
  if (composite.length > 0) return composite;

  const calendarGrid = parseSidearmCalendarGrid(html, school, start, end);
  if (calendarGrid.length > 0) return calendarGrid;

  const scheduleGrid = parseSidearmScheduleGrid(html, school, start, end);
  if (scheduleGrid.length > 0) return scheduleGrid;

  const events = [];
  const $ = cheerio.load(html);

  // Try __NEXT_DATA__ JSON first
  const nextDataText = $('script#__NEXT_DATA__').html();
  if (nextDataText) {
    try {
      const json = JSON.parse(nextDataText);
      const scheduleItems =
        json?.props?.pageProps?.schedule ||
        json?.props?.pageProps?.events ||
        json?.props?.pageProps?.games || [];

      for (const item of scheduleItems) {
        const rawDate = item.date || item.gameDate || item.startDate;
        if (!rawDate) continue;
        const gameDate = new Date(rawDate);
        if (isNaN(gameDate) || gameDate < start || gameDate > end) continue;

        const isHome = item.homeAway === 'home' || item.location === 'home' || !item.isAway;
        if (!isHome) continue;

        const sportRaw = item.sport?.name || item.sportName || 'other';
        const opponent = item.opponent?.name || item.opponentName || 'Opponent';

        // Extract venue from source data
        const scrapedVenueName = item.venue?.name || item.venueName || item.location?.name || null;
        const verification = verifyVenue({
          scrapedVenueName,
          defaultVenueId: school.defaultVenueId,
        });

        if (verification.excluded) {
          console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
          continue;
        }

        events.push(normalizeEvent({
          homeTeamId: school.scscTeamId,
          idSuffix: eventIdSuffix(sportRaw, opponent),
          awayTeamId: null,
          sport: sportRaw,
          level: school.level,
          gender: inferGender(sportRaw, item.gender),
          dateTime: gameDate.toISOString(),
          endTime: null,
          venueId: verification.venueId,
          venueSourceName: verification.venueSourceName,
          venueConfidence: verification.venueConfidence,
          isNeutralSite: verification.isNeutralSite,
          eventName: `${opponent} at ${school.name}`,
          ticketUrl: school.ticketUrl || null,
          price: school.price,
          conference: null,
          league: null,
          source: `juco-scraper:${school.id}`,
        }));
      }
      if (events.length > 0) return events;
    } catch { /* fall through */ }
  }

  // Fallback: parse <li class="sidearm-schedule-game"> blocks
  $('li.sidearm-schedule-game').each((_, el) => {
    const $block = $(el);
    const isAway =
      $block.hasClass('sidearm-schedule-game-away') || $block.attr('data-home-away') === 'away';
    if (isAway) return;

    const rawDate = $block.attr('data-date') || $block.find('time[datetime]').first().attr('datetime');
    if (!rawDate) return;
    const gameDate = new Date(rawDate);
    if (isNaN(gameDate) || gameDate < start || gameDate > end) return;

    const opponent = $block.find('[class*="opponent"]').first().text().trim() || 'Opponent';
    const sportRaw = $block.attr('data-sport') || 'other';

    // Try to extract venue from HTML
    const scrapedVenueName =
      $block.find('[class*="venue"], [class*="location"], [class*="facility"]').first().text().trim() || null;

    const verification = verifyVenue({
      scrapedVenueName,
      defaultVenueId: school.defaultVenueId,
    });

    if (verification.excluded) {
      console.log(`[${school.id}] Excluding event: ${opponent} — ${verification.excludeReason}`);
      return;
    }

    events.push(normalizeEvent({
      homeTeamId: school.scscTeamId,
      idSuffix: eventIdSuffix(sportRaw, opponent),
      awayTeamId: null,
      sport: sportRaw,
      level: school.level,
      gender: inferGender(sportRaw, null),
      dateTime: gameDate.toISOString(),
      endTime: null,
      venueId: verification.venueId,
      venueSourceName: verification.venueSourceName,
      venueConfidence: verification.venueConfidence,
      isNeutralSite: verification.isNeutralSite,
      eventName: `${opponent} at ${school.name}`,
      ticketUrl: null,
      price: school.price,
      conference: null,
      league: null,
      source: `juco-scraper:${school.id}`,
    }));
  });

  return events;
}

/**
 * Generic parser for schools without a known platform.
 * Extracts ISO dates and logs for manual review if nothing structured found.
 */
async function parseGenericJuco(html, school, start, end) {
  const events = [];
  const $ = cheerio.load(html);

  // Look for JSON-LD SportsEvent structured data
  const ldScripts = $('script[type="application/ld+json"]')
    .map((_, el) => $(el).html())
    .get();
  for (const json of ldScripts) {
    try {
      const data = JSON.parse(json);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item['@type'] !== 'SportsEvent') continue;
        const gameDate = new Date(item.startDate);
        if (isNaN(gameDate) || gameDate < start || gameDate > end) continue;

        const awayOrg = item.awayTeam?.name || item.competitor?.name || 'Opponent';
        const sportRaw = item.sport || 'other';

        // Extract venue from JSON-LD structured data
        const scrapedVenueName = item.location?.name || null;
        const venueCity = item.location?.address?.addressLocality || null;
        const venueState = item.location?.address?.addressRegion || null;
        const fullVenueName = [scrapedVenueName, venueCity, venueState].filter(Boolean).join(', ');

        const verification = verifyVenue({
          scrapedVenueName: fullVenueName || scrapedVenueName,
          defaultVenueId: school.defaultVenueId,
        });

        if (verification.excluded) {
          console.log(`[${school.id}] Excluding event: ${awayOrg} — ${verification.excludeReason}`);
          continue;
        }

        events.push(normalizeEvent({
          homeTeamId: school.scscTeamId,
          idSuffix: eventIdSuffix(sportRaw, awayOrg),
          awayTeamId: null,
          sport: sportRaw,
          level: school.level,
          gender: inferGender(sportRaw, null),
          dateTime: gameDate.toISOString(),
          endTime: null,
          venueId: verification.venueId,
          venueSourceName: verification.venueSourceName,
          venueConfidence: verification.venueConfidence,
          isNeutralSite: verification.isNeutralSite,
          eventName: `${awayOrg} at ${school.name}`,
          ticketUrl: school.ticketUrl || null,
          price: school.price,
          conference: null,
          league: null,
          source: `juco-scraper:${school.id}`,
        }));
      }
    } catch { continue; }
  }

  if (events.length === 0) {
    console.warn(`[${school.id}] No structured data found — manual review recommended for ${school.scheduleUrl}`);
  }

  return events;
}

// Parses WEBSHARE_PROXIES ("host:port:username:password" per line, as
// exported from the Webshare dashboard) into Playwright proxy configs.
function parseProxyList(raw) {
  if (!raw) return [];
  return raw
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const [host, port, username, password] = line.split(':');
      return { server: `http://${host}:${port}`, username, password };
    });
}

// Errors that mean the proxy (not the school's site) refused the connection.
// Webshare residential entries map to individual home IPs, some of which are
// offline at any moment, so these are worth retrying on another entry.
const PROXY_CONNECTION_ERROR = /ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_SSL_PROTOCOL_ERROR|ERR_TIMED_OUT|EMPTY_PAGE/;
// ERR_TIMED_OUT: the proxy's connection stalled (LACC on Dec 25), not a
// Playwright TimeoutError, so it needs its own match to get a retry.
// A residential IP can also hand back an empty page (Citrus and Rio Hondo on
// Dec 4: no title, 2 KB) or stall until the timeout (Mt. SAC on Dec 4 with
// 0 KB, El Camino on Dec 3). Both loaded on the next run, so retry them on
// another proxy too.
const EMPTY_PAGE_BYTES = 5000;
const PROXY_ATTEMPTS = 3;
// Wait before each retry. A proxy outage can last close to a minute, and
// retries 3s apart all landed inside one (9 schools lost on Oct 30, while a
// school retried 9s later got through).
const PROXY_RETRY_DELAYS_MS = [15000, 30000];
// Some outages outlast all three attempts (Nov 1: every school from El Camino
// on failed for 70s+), so schools the proxy refused get one more pass after
// the rest are done and a longer pause.
const PROXY_SECOND_PASS_DELAY_MS = 120000;

function isProxyConnectionError(err) {
  return PROXY_CONNECTION_ERROR.test(err?.message || '');
}

// School `idx` of `count` tries proxies idx, idx + count, idx + 2*count, ... so
// no two schools share an entry until the list runs out (then it wraps).
function proxyForAttempt(proxies, idx, count, attempt) {
  return proxies[(idx + attempt * count) % proxies.length];
}

async function scrapeWithProxyRetry(school, startDate, endDate, browser, proxies, idx, count) {
  if (proxies.length === 0) return scrapeJucoSchool(school, startDate, endDate, browser, undefined);
  // A single rotating endpoint hands out a new IP per connection, so retrying
  // the same entry is still worth it; the modulo just wraps a short list.
  const attempts = PROXY_ATTEMPTS;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await scrapeJucoSchool(school, startDate, endDate, browser, proxyForAttempt(proxies, idx, count, attempt));
    } catch (err) {
      const last = attempt === attempts - 1;
      console.warn(`[${school.id}] Load failed (attempt ${attempt + 1}/${attempts})${last ? '' : ', retrying on another proxy'}: ${err.message.split('\n')[0]}`);
      if (last) throw err;
      await new Promise(r => setTimeout(r, PROXY_RETRY_DELAYS_MS[attempt]));
    }
  }
}

// The parsers only read the schedule text, so nothing visual needs to load.
// Every byte here goes through the metered proxy (1 GB plan): skip images,
// fonts, media and stylesheets, plus ad, analytics and consent scripts.
// SIDEARM's own scripts and data calls still load, since they build the page.
const SKIPPED_RESOURCE_TYPES = new Set(['image', 'font', 'media', 'stylesheet']);
const SKIPPED_HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googletagmanager\.com|google-analytics\.com|googletagservices\.com|adtrafficquality\.google|adservice\.google\.com|amazon-adsystem\.com|criteo\.com|criteo\.net|ad\.gt|transcend-cdn\.com|facebook\.net|facebook\.com|twitter\.com|tiktok\.com|scorecardresearch\.com|quantserve\.com|taboola\.com|outbrain\.com|chartbeat\.com|chartbeat\.net|youtube\.com|vimeo\.com)$/;

function shouldSkipRequest(request) {
  if (SKIPPED_RESOURCE_TYPES.has(request.resourceType())) return true;
  try {
    return SKIPPED_HOSTS.test(new URL(request.url()).hostname);
  } catch {
    return false;
  }
}

function logZeroParseHints(school, html, jsonCalls) {
  const classCounts = {};
  for (const [, cls] of html.matchAll(/class="([^"]*(?:event|game|schedule)[^"]*)"/gi)) {
    for (const c of cls.split(/\s+/)) if (/event|game|schedule/i.test(c)) classCounts[c] = (classCounts[c] || 0) + 1;
  }
  const topClasses = Object.entries(classCounts).sort((a, b) => b[1] - a[1]).slice(0, 12)
    .map(([c, n]) => `${c}×${n}`).join(' ');
  console.warn(`[${school.id}] parsed 0 events from ${html.length}B page. classes: ${topClasses || '(none)'}`);
  const sample = cheerio.load(html)('.event-card, .cal-events-card, .event-box, .event-row').first();
  if (sample.length) console.warn(`[${school.id}]   first event markup: ${cheerio.load('')(sample).toString().replace(/\s+/g, ' ').slice(0, 1500)}`);
  for (const { url, body } of jsonCalls.slice(0, 8)) {
    console.warn(`[${school.id}]   json: ${url}`);
    if (body) console.warn(`[${school.id}]     body: ${body}`);
  }
}

// Bytes received per school, so the log shows what each run costs the proxy plan.
const transferBytes = new Map();

async function scrapeJucoSchool(school, startDate, endDate, browser, proxy) {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    ...(proxy ? { proxy } : {}),
  });
  await context.route('**/*', route => (shouldSkipRequest(route.request()) ? route.abort() : route.continue()));
  const page = await context.newPage();
  transferBytes.set(school.id, 0);
  page.on('requestfinished', async req => {
    const sizes = await req.sizes().catch(() => null);
    if (sizes) transferBytes.set(school.id, transferBytes.get(school.id) + sizes.responseBodySize + sizes.responseHeadersSize);
  });
  // Remember the JSON calls the page makes; when parsing finds nothing, they
  // point at the data API (and the markup to target) without guessing.
  const jsonCalls = [];
  page.on('response', async r => {
    if (!(r.headers()['content-type'] || '').includes('json')) return;
    const call = { url: r.url() };
    jsonCalls.push(call);
    // Keep a sample of schedule-looking payloads so the log shows their shape.
    if (/schedule|calendar/i.test(new URL(r.url()).pathname)) {
      call.body = await r.text().then(t => t.slice(0, 1500).replace(/\s+/g, ' ')).catch(() => null);
    }
  });
  try {
    // scheduleUrl may list fallbacks (sites differ on the composite path);
    // the first one that loads wins.
    let res;
    for (const url of [].concat(school.scheduleUrl)) {
      res = await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      // SIDEARM's composite schedule fetches game data client-side after the
      // page loads, so give it time to settle for the markup fallback. Some
      // pages never go quiet (LAMC timed out on Nov 27 and 29 after loading
      // over 1 MB), and the iCal feed doesn't need a settled page, so a page
      // that stays busy is read as it stands instead of failing the school.
      await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
      if (res?.ok()) break;
      console.warn(`[${school.id}] HTTP ${res ? res.status() : '(no response)'} — ${url}`);
    }
    if (!res?.ok()) return [];

    const html = await page.content();
    if (proxy && html.length < EMPTY_PAGE_BYTES && !cheerio.load(html)('title').first().text().trim()) {
      // Say what the site actually sent, so a page that comes back blank on
      // every proxy (Citrus, Harbor, LAVC and ELAC since Dec 14) can be
      // diagnosed from the run log.
      const headers = res.headers();
      const body = await res.text().catch(() => '');
      console.warn(`[${school.id}] empty page: HTTP ${res.status()}, content-type ${headers['content-type'] || '(none)'}, ` +
        `${body.length} bytes, server ${headers.server || '(none)'}, final URL ${page.url()}, body: ${JSON.stringify(body.slice(0, 300))}`);
      throw new Error(`EMPTY_PAGE: ${html.length} bytes with no title at ${page.url()}`);
    }
    const wrongPage = wrongPageReason(school, page.url(), html);
    if (wrongPage) {
      console.warn(`[${school.id}] Wrong page, skipping: ${wrongPage}`);
      return [];
    }
    console.log(`[${school.id}] schedule page: ${page.url()}`);

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (school.platform === 'sidearm') {
      // The in-page fetch can fail outright ("Failed to fetch") while the
      // site's bot check is still settling: Rio Hondo Dec 19, Mt. SAC Dec 25,
      // El Camino Dec 28, each fine the next night. The markup fallback
      // doesn't read those pages, so give the feed one more try first.
      let feed = null;
      for (let attempt = 1; attempt <= ICS_ATTEMPTS; attempt++) {
        try {
          feed = await fetchPrestoIcs(page, school, start, end);
          break;
        } catch (err) {
          console.warn(`[${school.id}] iCal feed failed (attempt ${attempt}/${ICS_ATTEMPTS}): ${err.message}`);
          if (attempt < ICS_ATTEMPTS) await page.waitForTimeout(ICS_RETRY_DELAY_MS);
        }
      }
      if (feed) {
        console.log(`[${school.id}] read ${feed.length} home games from the iCal feed`);
        // The feed is the school's whole schedule, so games it no longer
        // lists can be dropped (see removeDroppedJucoEvents).
        feed.complete = true;
        return feed;
      }
      console.warn(`[${school.id}] no iCal feed, parsing the page markup`);
    }

    const events = school.platform === 'sidearm'
      ? await parseSidearmJuco(html, school, start, end)
      : await parseGenericJuco(html, school, start, end);

    if (events.length === 0) logZeroParseHints(school, html, jsonCalls);
    return events;
  } catch (err) {
    // A dead residential IP fails the tunnel in about a second; let the caller
    // retry the school on a different proxy instead of giving up on it.
    if (proxy && (isProxyConnectionError(err) || err.name === 'TimeoutError')) throw err;
    const msg = err.name === 'TimeoutError' ? 'timed out after 45s' : err.message;
    console.warn(`[${school.id}] Scrape error: ${msg}`);
    return [];
  } finally {
    await page.close();
    await context.close();
  }
}

/**
 * Scrape SIDEARM-style schedule pages with a real browser. `proxies` is only
 * needed for sites that block by IP.
 */
async function scrapeSidearmSchools(schools, startDate, endDate, proxies = []) {
  const browser = await chromium.launch();
  if (proxies.length > 0) {
    console.log(`[sidearm] Routing through ${proxies.length} rotating proxies`);
  }

  // Residential proxy bandwidth is real-home-network speed, not datacenter —
  // scraping too many schools at once over one shared connection starved
  // requests (timeouts) and even broke the proxy tunnel itself under burst
  // load (ERR_TUNNEL_CONNECTION_FAILED). Small batches with a short stagger
  // between them keep each connection healthy.
  const BATCH_SIZE = proxies.length > 0 ? 2 : 4;
  const results = [];
  const runBatches = async indices => {
    for (let b = 0; b < indices.length; b += BATCH_SIZE) {
      if (b > 0 && proxies.length > 0) await new Promise(r => setTimeout(r, 1500));
      const batch = indices.slice(b, b + BATCH_SIZE);
      const batchResults = await Promise.allSettled(
        batch.map(i => scrapeWithProxyRetry(schools[i], startDate, endDate, browser, proxies, i, schools.length))
      );
      batch.forEach((i, j) => { results[i] = batchResults[j]; });
    }
  };
  try {
    await runBatches(schools.map((_, i) => i));
    const refused = results
      .map((r, i) => (r.status === 'rejected' && isProxyConnectionError(r.reason) ? i : -1))
      .filter(i => i >= 0);
    if (refused.length > 0) {
      console.warn(`[sidearm] proxy refused ${refused.length} schools; trying them again in ${PROXY_SECOND_PASS_DELAY_MS / 1000}s`);
      await new Promise(r => setTimeout(r, PROXY_SECOND_PASS_DELAY_MS));
      await runBatches(refused);
    }
  } finally {
    await browser.close();
  }

  const events = [];
  // Sources whose full iCal feed was read this run.
  events.completeSources = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const school = schools[i];
    const kb = Math.round((transferBytes.get(school.id) || 0) / 1024);
    if (result.status === 'fulfilled') {
      console.log(`[${school.id}] fetched ${result.value.length} events (${kb} KB transferred)`);
      events.push(...result.value);
      if (result.value.complete) events.completeSources.push(`juco-scraper:${school.id}`);
    } else {
      console.warn(`[${school.id}] failed: ${result.reason?.message?.split('\n')[0]}`);
    }
  }
  const totalBytes = schools.reduce((sum, s) => sum + (transferBytes.get(s.id) || 0), 0);
  console.log(`[sidearm] ${(totalBytes / 1024 / 1024).toFixed(1)} MB transferred${proxies.length > 0 ? ' through the proxy' : ''}`);
  return events;
}

async function scrapeAllJuco(startDate, endDate) {
  // A real (non-headless-detectable) browser is required here — every LA
  // County CCCAA school's SIDEARM-hosted athletics site sits behind edge bot
  // detection (CloudFront/WAF) that uniformly blocks plain HTTP requests
  // with a 405, regardless of headers or User-Agent. Verified against the
  // real network (not just this sandbox) before committing to this.
  //
  // That same edge detection also blocks by IP reputation, so requests are
  // additionally routed through rotating proxies (one context per school,
  // proxies cycled round-robin) when WEBSHARE_PROXIES is set.
  return scrapeSidearmSchools(JUCO_SCHOOLS, startDate, endDate, parseProxyList(process.env.WEBSHARE_PROXIES));
}

module.exports = {
  scrapeAllJuco, scrapeSidearmSchools, JUCO_SCHOOLS, pickOpponent, eventIdSuffix, shouldSkipRequest,
  isProxyConnectionError, proxyForAttempt, wrongPageReason, parsePrestoIcs,
};
