'use client';

import { useState } from 'react';
import type { Filters, Team, Venue, NearMeState } from '@/lib/types';
import {
  SPORT_LABELS,
  LEVEL_LABELS,
  GENDER_LABELS,
  PRICE_LABELS,
  TIME_LABELS,
  DAY_TYPE_LABELS,
  AREA_LABELS,
  DEFAULT_FILTERS,
} from '@/lib/constants';
import { getActiveFilterCount, isFiltersEmpty } from '@/lib/filters';
import { lookupZipCode, isValidZipFormat } from '@/lib/zipcodes';

const RADIUS_OPTIONS = [5, 10, 25, 50] as const;

type EnumFilterKey = 'sport' | 'level' | 'timeOfDay' | 'dayType' | 'gender' | 'price' | 'area';

interface EnumFilterSection {
  key: EnumFilterKey;
  title: string;
  labels: Record<string, string>;
  defaultOpen: boolean;
  exclude?: string[];
}

const ENUM_FILTER_SECTIONS: EnumFilterSection[] = [
  { key: 'sport', title: 'Sport', labels: SPORT_LABELS, defaultOpen: true },
  // High school is out of scope for v1 (see SPEC.md §13) — hidden, not deleted, so it's a one-line change to enable.
  { key: 'level', title: 'Level', labels: LEVEL_LABELS, defaultOpen: true, exclude: ['high_school'] },
  { key: 'timeOfDay', title: 'Time of Day', labels: TIME_LABELS, defaultOpen: false },
  { key: 'dayType', title: 'Day Type', labels: DAY_TYPE_LABELS, defaultOpen: false },
  { key: 'gender', title: 'Gender', labels: GENDER_LABELS, defaultOpen: false },
  { key: 'price', title: 'Price', labels: PRICE_LABELS, defaultOpen: false, exclude: ['tbd'] },
  { key: 'area', title: 'Area', labels: AREA_LABELS, defaultOpen: false },
];

interface FilterSidebarProps {
  filters: Filters;
  onFiltersChange: (filters: Filters) => void;
  teams: Record<string, Team>;
  venues: Record<string, Venue>;
  nearMe: NearMeState;
  onNearMeChange: (state: NearMeState) => void;
}

function FilterSection({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-border pb-3">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between py-2 text-sm font-semibold text-ink"
      >
        {title}
        <svg
          className={`h-4 w-4 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
      {open && <div className="mt-1 space-y-1">{children}</div>}
    </div>
  );
}

function CheckboxFilter({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm text-ink-light transition-colors hover:bg-cream-dark">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-border text-burnt-orange focus:ring-burnt-orange"
      />
      {label}
    </label>
  );
}

export default function FilterSidebar({
  filters,
  onFiltersChange,
  teams,
  venues,
  nearMe,
  onNearMeChange,
}: FilterSidebarProps) {
  const activeCount = getActiveFilterCount(filters) + (nearMe.active ? 1 : 0);
  const hasActiveFilters = !isFiltersEmpty(filters) || nearMe.active;

  const [zipInput, setZipInput] = useState(nearMe.zipCode || '');
  const [zipError, setZipError] = useState<string | null>(null);

  // The desktop sidebar and mobile drawer are separate instances, and the
  // location can also be cleared from outside (Clear Filters). Keep the zip
  // box in step with the applied zip whenever that changes.
  const [syncedZip, setSyncedZip] = useState(nearMe.zipCode);
  if (nearMe.zipCode !== syncedZip) {
    setSyncedZip(nearMe.zipCode);
    setZipInput(nearMe.zipCode || '');
    setZipError(null);
  }

  function requestNearMe() {
    onNearMeChange({ ...nearMe, status: 'loading', active: false });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onNearMeChange({
          active: true,
          status: 'granted',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          radiusMiles: nearMe.radiusMiles,
          source: 'gps',
          zipCode: null,
        });
        setZipInput('');
        setZipError(null);
      },
      () => {
        onNearMeChange({ ...nearMe, status: 'denied', active: false });
      }
    );
  }

  function submitZipCode() {
    const zip = zipInput.trim();
    if (!isValidZipFormat(zip)) {
      setZipError('Enter a 5-digit zip code');
      return;
    }
    const coords = lookupZipCode(zip);
    if (!coords) {
      setZipError('Zip code not in LA County');
      return;
    }
    setZipError(null);
    onNearMeChange({
      active: true,
      status: 'granted',
      lat: coords.lat,
      lng: coords.lng,
      radiusMiles: nearMe.radiusMiles,
      source: 'zip',
      zipCode: zip,
    });
  }

  function clearLocation() {
    setZipInput('');
    setZipError(null);
    onNearMeChange({
      active: false,
      status: 'idle',
      lat: null,
      lng: null,
      radiusMiles: nearMe.radiusMiles,
      source: null,
      zipCode: null,
    });
  }

  function toggleArrayFilter<K extends keyof Filters>(key: K, value: string) {
    const arr = filters[key] as string[];
    const newArr = arr.includes(value)
      ? arr.filter((v) => v !== value)
      : [...arr, value];
    onFiltersChange({ ...filters, [key]: newArr });
  }

  const isZipLocation = nearMe.status === 'granted' && nearMe.source === 'zip';
  const zipForm = (
    <>
      <form
        onSubmit={(e) => { e.preventDefault(); submitZipCode(); }}
        className="flex gap-1.5"
      >
        <input
          type="text"
          inputMode="numeric"
          maxLength={5}
          placeholder="Zip code"
          value={zipInput}
          onChange={(e) => {
            setZipInput(e.target.value.replace(/\D/g, ''));
            setZipError(null);
          }}
          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burnt-orange focus:outline-none focus:ring-1 focus:ring-burnt-orange"
        />
        <button
          type="submit"
          className="shrink-0 rounded-md bg-navy px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-navy-light"
        >
          Go
        </button>
      </form>
      {zipError && (
        <p className="px-1 text-xs text-burnt-orange">{zipError}</p>
      )}
    </>
  );

  return (
    <div className="space-y-1">
      {/* Header */}
      <div className="flex items-center justify-between pb-2">
        <h3 className="font-display text-lg tracking-wide text-navy dark:text-gold uppercase">
          Filters
        </h3>
        {hasActiveFilters && (
          <button
            onClick={() => {
              onFiltersChange(DEFAULT_FILTERS);
              if (nearMe.active) clearLocation();
            }}
            className="text-xs font-medium text-burnt-orange hover:text-burnt-orange-dark"
          >
            Clear All ({activeCount})
          </button>
        )}
      </div>

      {/* Near Me */}
      <div className="border-b border-border pb-3">
        <div className="py-2 text-sm font-semibold text-ink">Near Me</div>

        {nearMe.status !== 'granted' && (
          <div className="space-y-2">
            {/* GPS button */}
            <button
              onClick={requestNearMe}
              className="flex w-full items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-ink-light transition-colors hover:bg-cream-dark hover:text-burnt-orange"
            >
              <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
              </svg>
              {nearMe.status === 'loading' ? 'Getting location...' : 'Use My Location'}
            </button>

            {nearMe.status === 'denied' && (
              <p className="px-1 text-xs text-burnt-orange">Location denied by browser.</p>
            )}

            {/* Divider */}
            <div className="flex items-center gap-2">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[10px] font-medium text-ink-muted uppercase">or</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            {zipForm}
          </div>
        )}

        {nearMe.status === 'granted' && (
          <div className="space-y-2">
            {/* Active location indicator: zip stays editable, GPS shows a chip */}
            {isZipLocation ? zipForm : (
              <div className="flex items-center gap-1.5 rounded-md bg-cream-dark px-2 py-1.5 text-xs text-ink-light">
                <svg className="h-3.5 w-3.5 shrink-0 text-live-green" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                </svg>
                GPS location
              </div>
            )}

            {/* Radius selector */}
            <div className="flex gap-1">
              {RADIUS_OPTIONS.map((miles) => (
                <button
                  key={miles}
                  onClick={() => onNearMeChange({ ...nearMe, radiusMiles: miles })}
                  className={`flex-1 rounded py-1 text-xs font-medium transition-colors ${
                    nearMe.radiusMiles === miles
                      ? 'bg-navy text-white'
                      : 'border border-border text-ink-muted hover:bg-cream-dark'
                  }`}
                >
                  {miles}mi
                </button>
              ))}
            </div>

            <button
              onClick={clearLocation}
              className="text-xs text-ink-muted hover:text-burnt-orange"
            >
              Clear location
            </button>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="pb-3">
        <input
          type="text"
          placeholder="Search teams, venues..."
          value={filters.search}
          onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-burnt-orange focus:outline-none focus:ring-1 focus:ring-burnt-orange"
        />
      </div>

      {/* Sport / Level / Time of Day / Day Type / Gender / Price / Area — all driven by ENUM_FILTER_SECTIONS above */}
      {ENUM_FILTER_SECTIONS.map(({ key, title, labels, defaultOpen, exclude }) => (
        <FilterSection key={key} title={title} defaultOpen={defaultOpen}>
          {Object.entries(labels)
            .filter(([value]) => !exclude?.includes(value))
            .map(([value, label]) => (
              <CheckboxFilter
                key={value}
                label={label}
                checked={(filters[key] as string[]).includes(value)}
                onChange={() => toggleArrayFilter(key, value)}
              />
            ))}
        </FilterSection>
      ))}

      {/* Teams */}
      <FilterSection title="Team" defaultOpen={false}>
        {Object.values(teams)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((team) => (
            <CheckboxFilter
              key={team.id}
              label={team.name}
              checked={filters.team.includes(team.id)}
              onChange={() => toggleArrayFilter('team', team.id)}
            />
          ))}
      </FilterSection>

      {/* Venues */}
      <FilterSection title="Venue" defaultOpen={false}>
        {Object.values(venues)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((venue) => (
            <CheckboxFilter
              key={venue.id}
              label={venue.name}
              checked={filters.venue.includes(venue.id)}
              onChange={() => toggleArrayFilter('venue', venue.id)}
            />
          ))}
      </FilterSection>
    </div>
  );
}
