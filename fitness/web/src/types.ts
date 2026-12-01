export type Surface = 'road' | 'trail';
export type Mode = 'training' | 'race';

export interface RaceInfo {
  bib?: string;
  resultS?: number;
  rank?: number | null;
}

export interface Run {
  id: string;
  surface: Surface;
  mode: Mode;
  name?: string; // race 时为比赛名
  distanceKm: number;
  durationS: number;
  calories?: number;
  avgHr?: number;
  maxHr?: number;
  cadence?: number; // 步频 spm
  elevationGainM?: number; // 累计爬升
  note?: string;
  race?: RaceInfo;
}

export interface DayRecord {
  date: string; // YYYY-MM-DD
  runs: Run[];
}

export interface RaceFeeItem {
  date: string;
  category: string[];
  type: string;
  amountCents: number; // 已含退款冲减（负数）
  note?: string;
}

export interface RaceFee {
  totalCents: number;
  items: RaceFeeItem[];
}

export interface RacesData {
  syncedAt?: string | null;
  races: Record<string, RaceFee>;
}

export interface Config {
  targets: {
    weeklyKm: number;
    monthlyKm: number;
  };
}

export type TrainingKind = 'strength' | 'cardio' | 'xunji_run';
export type StrengthSplit = 'push' | 'pull' | 'legs' | 'shoulder' | 'core' | 'other';

export interface TrainingSet {
  done: boolean;
  w?: number;
  r?: number;
  t?: number;
  rpe?: string;
  type?: string; // '热' | '减' | ''
}

export interface TrainingMovement {
  name: string;
  exetype?: string;
  singleSide?: boolean;
  sets: TrainingSet[];
}

export interface TrainingSession {
  id: string;
  kind: TrainingKind;
  title: string;
  activity?: string;
  split?: StrengthSplit;
  startMs?: number;
  durationS: number;
  calories?: number;
  distanceKm?: number;
  avgHr?: number;
  maxHr?: number;
  volumeKg?: number;
  doneSets?: number;
  totalSets?: number;
  movements?: TrainingMovement[];
}

export interface TrainingDay {
  date: string; // YYYY-MM-DD
  source: 'full' | 'light';
  sessions: TrainingSession[];
}

export interface BodyDay {
  date: string; // YYYY-MM-DD
  weight?: number;
  bodyfat?: number;
  [key: string]: string | number | undefined;
}

export interface RaceCheckpoint {
  id: string;
  name: string;
  km: number;
  eleM?: number;
  cutoffTime?: string; // HH:MM
  services?: string[];
  stopBudgetSec?: number;
  note?: string;
}

export interface RaceStrategy {
  key: 'conservative' | 'recommended' | 'aggressive';
  label: string;
  tagline: string;
  hrRange: string;
  eqPaceSec: number[];
  cpStopSec: number[];
  summary: string;
}

export interface RaceHazard {
  id: string;
  startKm: number;
  endKm: number;
  peakKm: number;
  title: string;
  badge: string;
  severity: 'medium' | 'high' | 'extreme';
  statsText: string;
  tactic: string;
}

export interface RaceSplit5k {
  startKm: number;
  endKm: number;
  distanceKm: number;
  gainM: number;
  lossM: number;
  startEleM: number;
  endEleM: number;
  difficulty: number;
  tag: string;
  hrLabel: string;
  fuel: string;
  tip: string;
}

export interface TaperDay {
  date: string;
  weekday: string;
  phase: string;
  type: 'rest' | 'easy' | 'test' | 'race';
  title: string;
  distanceHint: string;
  hrCap: string;
  detail: string;
  focus: string;
}

export interface TimelineItem {
  time: string;
  title: string;
  desc: string;
}

export interface ChecklistGroup {
  key: string;
  title: string;
  items: { id: string; label: string }[];
}

export interface RacePlan {
  id: string;
  name: string;
  group: string;
  date: string;
  startTime: string;
  earlierWaves: { group: string; startTime: string }[];
  cutoffHours: number;
  cutoffTime: string;
  pickupDate: string;
  pickupWindow: string;
  location: string;
  gpxSource: string;
  gpxNote: string;
  stats: {
    distanceKm: number;
    gainM: number;
    lossM: number;
    rawGainM: number;
    minEleM: number;
    minEleKm: number;
    maxEleM: number;
    maxEleKm: number;
    startEleM: number;
    endEleM: number;
    eqDistanceKm: number;
  };
  checkpoints: RaceCheckpoint[];
  strategies: RaceStrategy[];
  hazards: RaceHazard[];
  splits5k: RaceSplit5k[];
  taperDays: TaperDay[];
  timelines: {
    pickupDay: TimelineItem[];
    raceDay: TimelineItem[];
    waveNotes: { title: string; desc: string }[];
  };
  checklists: ChecklistGroup[];
  /** [km, eleM, cumGainM, gradePct] */
  profile: [number, number, number, number][];
  /** [km, lat, lon, eleM] */
  track: [number, number, number, number][];
}
