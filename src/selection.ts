import type { Edit } from './audio';

export interface TimeRange { start: number; end: number }

export function clampRange(range: TimeRange, duration: number): TimeRange {
  const clamp = (n: number) => Math.max(0, Math.min(duration, Number.isFinite(n) ? n : 0));
  return { start: clamp(range.start), end: clamp(range.end) };
}

export function validRange(range: TimeRange, duration: number): boolean {
  return Number.isFinite(range.start) && Number.isFinite(range.end)
    && range.start >= 0 && range.end > range.start && range.end <= duration + 1e-6;
}

export function rangeAfterEdit(range: TimeRange, kind: Edit, duration: number): TimeRange {
  // Deletion removes the selected time span. Collapse the selection at the splice
  // rather than silently selecting other audio for the next operation.
  if(kind==='trim')return {start:0,end:duration};
  return clampRange(kind === 'delete' ? { start: range.start, end: range.start } : range, duration);
}

export function formatTime(seconds: number): string {
  const hundredths = Math.round(Math.max(0, seconds) * 100);
  return `${String(Math.floor(hundredths / 6000)).padStart(2, '0')}:${String(Math.floor(hundredths / 100) % 60).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`;
}
