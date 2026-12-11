"use client";

import { useMemo } from "react";
import { getSupportedTimezones } from "@/lib/timezone";

interface TimezoneSelectProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (timezone: string) => void;
  disabled?: boolean;
  hint?: string;
}

export function TimezoneSelect({
  id = "timezone",
  label = "Timezone",
  value,
  onChange,
  disabled = false,
  hint,
}: TimezoneSelectProps) {
  const timezones = useMemo(() => {
    const list = getSupportedTimezones();
    if (value && !list.includes(value)) {
      return [value, ...list];
    }
    return list;
  }, [value]);

  function handleDetectTimezone() {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) {
        onChange(detected);
      }
    } catch {
      // Ignore detection failure
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
        <button
          type="button"
          onClick={handleDetectTimezone}
          disabled={disabled}
          className="text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
        >
          Use browser timezone
        </button>
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-100 disabled:text-slate-500"
      >
        {timezones.map((tz) => (
          <option key={tz} value={tz}>
            {tz.replace(/_/g, " ")}
          </option>
        ))}
      </select>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
