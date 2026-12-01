import runningRaw from '@data/running.json';
import trainingRaw from '@data/training.json';
import bodyRaw from '@data/body.json';
import racesRaw from '@data/races.json';
import configRaw from '@data/config.json';
import racePlanRaw from '@data/race-plan.json';
import type { BodyDay, Config, DayRecord, RacePlan, RacesData, TrainingDay } from './types';

export const config = configRaw as unknown as Config;

const running = runningRaw as unknown as DayRecord[];
const training = trainingRaw as unknown as TrainingDay[];
const body = bodyRaw as unknown as BodyDay[];

/** date string -> running day record. */
export const records: Map<string, DayRecord> = new Map(
  running.map((r) => [r.date, r as DayRecord]),
);

/** date string -> Xunji training day record. */
export const trainingRecords: Map<string, TrainingDay> = new Map(
  training.map((t) => [t.date, t as TrainingDay]),
);

/** date string -> body metrics day record. */
export const bodyRecords: Map<string, BodyDay> = new Map(
  body.map((b) => [b.date, b as BodyDay]),
);

export const racesData = racesRaw as unknown as RacesData;
export const racePlan = racePlanRaw as unknown as RacePlan;

/** All running day records sorted ascending by date. */
export function sortedRecords(): DayRecord[] {
  return [...records.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** All training day records sorted ascending by date. */
export function sortedTraining(): TrainingDay[] {
  return [...trainingRecords.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** All body records sorted ascending by date. */
export function sortedBody(): BodyDay[] {
  return [...bodyRecords.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Union of all dates that have either running or training records, sorted ascending. */
export function allActivityDates(): string[] {
  const s = new Set<string>([...records.keys(), ...trainingRecords.keys()]);
  return [...s].sort();
}

/** Earliest / latest date present in the data. */
export function dataRange(): { min: string; max: string } | null {
  const all = allActivityDates();
  if (all.length === 0) return null;
  return { min: all[0], max: all[all.length - 1] };
}
