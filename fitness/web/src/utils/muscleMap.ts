import { allActivityDates, records, trainingRecords } from '../data';
import type { Run, TrainingSession } from '../types';
import { hasKeepRun } from './trainingStats';

export type MuscleId =
  | 'chest'
  | 'shoulders_front'
  | 'shoulders_rear'
  | 'back'
  | 'lower_back'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'core'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'adductors'
  | 'calves';

export interface MuscleMeta {
  id: MuscleId;
  label: string;
  short: string;
  side: 'front' | 'back' | 'both';
  recoveryHours: number;
  weeklyTargetMin: number;
  weeklyTargetMax: number;
  group: 'push' | 'pull' | 'legs_front' | 'legs_back' | 'core';
}

export const MUSCLE_META: Record<MuscleId, MuscleMeta> = {
  chest: { id: 'chest', label: '胸部', short: '胸', side: 'front', recoveryHours: 72, weeklyTargetMin: 10, weeklyTargetMax: 20, group: 'push' },
  shoulders_front: { id: 'shoulders_front', label: '肩前/中束', short: '肩前中', side: 'front', recoveryHours: 48, weeklyTargetMin: 8, weeklyTargetMax: 16, group: 'push' },
  shoulders_rear: { id: 'shoulders_rear', label: '肩后束/斜方', short: '肩后束', side: 'back', recoveryHours: 48, weeklyTargetMin: 6, weeklyTargetMax: 14, group: 'pull' },
  back: { id: 'back', label: '背阔/上背', short: '背部', side: 'back', recoveryHours: 72, weeklyTargetMin: 10, weeklyTargetMax: 20, group: 'pull' },
  lower_back: { id: 'lower_back', label: '下背/竖脊', short: '下背', side: 'back', recoveryHours: 72, weeklyTargetMin: 4, weeklyTargetMax: 10, group: 'legs_back' },
  biceps: { id: 'biceps', label: '肱二头肌', short: '二头', side: 'front', recoveryHours: 48, weeklyTargetMin: 8, weeklyTargetMax: 16, group: 'pull' },
  triceps: { id: 'triceps', label: '肱三头肌', short: '三头', side: 'back', recoveryHours: 48, weeklyTargetMin: 8, weeklyTargetMax: 16, group: 'push' },
  forearms: { id: 'forearms', label: '前臂', short: '前臂', side: 'both', recoveryHours: 48, weeklyTargetMin: 4, weeklyTargetMax: 10, group: 'pull' },
  core: { id: 'core', label: '核心/腹肌', short: '核心', side: 'front', recoveryHours: 48, weeklyTargetMin: 6, weeklyTargetMax: 16, group: 'core' },
  glutes: { id: 'glutes', label: '臀肌', short: '臀', side: 'back', recoveryHours: 72, weeklyTargetMin: 8, weeklyTargetMax: 18, group: 'legs_back' },
  quads: { id: 'quads', label: '股四头肌', short: '股四', side: 'front', recoveryHours: 72, weeklyTargetMin: 10, weeklyTargetMax: 20, group: 'legs_front' },
  hamstrings: { id: 'hamstrings', label: '腘绳肌', short: '腘绳肌', side: 'back', recoveryHours: 72, weeklyTargetMin: 8, weeklyTargetMax: 16, group: 'legs_back' },
  adductors: { id: 'adductors', label: '内收肌', short: '内收', side: 'front', recoveryHours: 48, weeklyTargetMin: 4, weeklyTargetMax: 12, group: 'legs_front' },
  calves: { id: 'calves', label: '小腿', short: '小腿', side: 'back', recoveryHours: 48, weeklyTargetMin: 6, weeklyTargetMax: 14, group: 'legs_back' },
};

export const ALL_MUSCLES: MuscleId[] = Object.keys(MUSCLE_META) as MuscleId[];

export type MuscleWeights = Partial<Record<MuscleId, number>>;

/** 精确覆盖全部已知训记动作的解剖肌群权重（主肌群 1.0，协同肌群 0.3~0.85）。 */
const EXACT_MOVEMENT_MAP: Record<string, MuscleWeights> = {
  // 胸
  '杠铃卧推': { chest: 1, triceps: 0.45, shoulders_front: 0.4 },
  '上斜哑铃卧推': { chest: 1, shoulders_front: 0.5, triceps: 0.4 },
  '哑铃卧推': { chest: 1, triceps: 0.4, shoulders_front: 0.35 },
  '上斜史密斯机卧推': { chest: 1, shoulders_front: 0.5, triceps: 0.4 },
  '器械推胸': { chest: 1, triceps: 0.4, shoulders_front: 0.35 },
  '下斜悍马机推胸': { chest: 1, triceps: 0.4, shoulders_front: 0.3 },
  '蝴蝶机夹胸（版本2）': { chest: 1, shoulders_front: 0.3 },
  '把手式蝴蝶机飞鸟': { chest: 1, shoulders_front: 0.3 },
  '悍马机大剪刀': { chest: 1, shoulders_front: 0.35, triceps: 0.3 },
  // 三头
  '双杠臂屈伸': { triceps: 1, chest: 0.7, shoulders_front: 0.35 },
  '窄距俯卧撑': { triceps: 1, chest: 0.6, shoulders_front: 0.3 },
  '绳索臂屈伸': { triceps: 1 },
  '单手绳索臂屈伸': { triceps: 1 },
  '直杆绳索下压': { triceps: 1 },
  '仰卧杠铃臂屈伸': { triceps: 1 },
  '仰卧EZ杆臂屈伸': { triceps: 1 },
  // 肩前/中
  '器械坐姿推举': { shoulders_front: 1, triceps: 0.45 },
  '哑铃推肩': { shoulders_front: 1, triceps: 0.4 },
  '史密斯机推举': { shoulders_front: 1, triceps: 0.4 },
  '侧平举': { shoulders_front: 1 },
  'Y字绳索侧平举': { shoulders_front: 1, shoulders_rear: 0.3 },
  'Y字侧平举': { shoulders_front: 1, shoulders_rear: 0.3 },
  '绳索侧平举（单边）': { shoulders_front: 1 },
  '站姿器械侧平举': { shoulders_front: 1 },
  '半俯身侧平举': { shoulders_front: 0.7, shoulders_rear: 0.7 },
  // 肩后束
  '蝴蝶机反向飞鸟': { shoulders_rear: 1, back: 0.35 },
  '绳索交叉后束飞鸟': { shoulders_rear: 1 },
  '面拉': { shoulders_rear: 1, back: 0.4 },
  '俯身飞鸟': { shoulders_rear: 1, back: 0.35 },
  // 背
  '引体向上': { back: 1, biceps: 0.5, forearms: 0.4, shoulders_rear: 0.3 },
  'V-bar下拉': { back: 1, biceps: 0.45, forearms: 0.3 },
  '宽距下拉': { back: 1, biceps: 0.4, shoulders_rear: 0.3 },
  '宽距高位下拉': { back: 1, biceps: 0.4, shoulders_rear: 0.3 },
  '对握高位下拉': { back: 1, biceps: 0.45 },
  '单手下拉': { back: 1, biceps: 0.4, forearms: 0.3 },
  '拉杆坐姿划船(宽握)': { back: 1, shoulders_rear: 0.5, biceps: 0.4 },
  '器械划船2': { back: 1, biceps: 0.4, shoulders_rear: 0.35 },
  '单手悍马机划船': { back: 1, biceps: 0.4, shoulders_rear: 0.35 },
  '坐姿划船': { back: 1, shoulders_rear: 0.4, biceps: 0.4 },
  '反手杠铃划船': { back: 1, biceps: 0.5, lower_back: 0.35 },
  '单边大剪刀划船': { back: 1, biceps: 0.4, shoulders_rear: 0.35 },
  '绳索单边侧拉_手扶': { back: 1, biceps: 0.35 },
  '绳索直臂下压': { back: 1, triceps: 0.3 },
  '铁杆直臂下压': { back: 1, triceps: 0.3 },
  // 二头 & 前臂
  'EZ杆二头弯举': { biceps: 1, forearms: 0.35 },
  '哑铃轮换弯举': { biceps: 1, forearms: 0.35 },
  '哑铃弯举': { biceps: 1, forearms: 0.3 },
  '上斜哑铃弯举': { biceps: 1 },
  '牧师凳弯举': { biceps: 1 },
  '平板凳绳索弯举': { biceps: 1 },
  '直杆绳索弯举': { biceps: 1, forearms: 0.3 },
  '绳索弯举': { biceps: 1 },
  '上举式器械弯举': { biceps: 1 },
  '坐姿绳索铁杆弯举': { biceps: 1 },
  '器械弯举': { biceps: 1 },
  '锤式弯举': { biceps: 1, forearms: 0.7 },
  '正握牧师器弯举': { forearms: 1, biceps: 0.7 },
  '直杆正手绳索弯举': { forearms: 1, biceps: 0.6 },
  // 核心
  '悬挂抬腿': { core: 1, forearms: 0.3 },
  '死虫': { core: 1 },
  '滑轮器卷腹': { core: 1 },
  '坐姿器械卷腹': { core: 1 },
  '站姿绳索卷腹': { core: 1 },
  '卷腹': { core: 1 },
  '绳索Pallof推': { core: 1 },
  // 臀腿 & 髋部激活
  '杠铃深蹲': { quads: 1, glutes: 0.8, lower_back: 0.4, core: 0.35 },
  '深蹲': { quads: 1, glutes: 0.8, core: 0.3 },
  '器械坐姿深蹲': { quads: 1, glutes: 0.7 },
  '哈克机深蹲': { quads: 1, glutes: 0.6 },
  '哈克机反向深蹲': { glutes: 1, hamstrings: 0.7, quads: 0.6 },
  '器械倒蹬': { quads: 1, glutes: 0.7, hamstrings: 0.3 },
  '坐姿腿屈伸': { quads: 1 },
  '哑铃保加利亚蹲': { quads: 1, glutes: 0.85, hamstrings: 0.35 },
  '坐姿腿弯举': { hamstrings: 1 },
  '哑铃直腿硬拉': { hamstrings: 1, glutes: 0.75, lower_back: 0.5 },
  '单腿哑铃硬拉': { hamstrings: 1, glutes: 0.8, lower_back: 0.45 },
  '杠铃罗马尼亚硬拉': { hamstrings: 1, glutes: 0.8, lower_back: 0.55 },
  '山羊挺身': { lower_back: 1, glutes: 0.65, hamstrings: 0.5 },
  '杠铃臀冲': { glutes: 1, hamstrings: 0.45 },
  '坐姿髋外展': { glutes: 1 },
  '坐姿髋内收': { adductors: 1 },
  '青蛙趴抬腿': { adductors: 1, glutes: 0.5 },
  '青蛙式后屈伸': { glutes: 1, adductors: 0.5, core: 0.3 },
  '9090旋转': { adductors: 0.8, glutes: 0.6, core: 0.4 },
  '最伟大拉伸': { hamstrings: 0.5, glutes: 0.5, adductors: 0.5, core: 0.4 },
  // 小腿
  '站姿器械提踵': { calves: 1 },
  '史密斯机提踵': { calves: 1 },
};

/** 中文关键词兜底，确保后续新增动作也能准确归类。 */
export function musclesForMovement(name: string): MuscleWeights {
  if (EXACT_MOVEMENT_MAP[name]) return EXACT_MOVEMENT_MAP[name];
  const n = name.trim();
  if (n.includes('提踵')) return { calves: 1 };
  if (n.includes('髋内收') || n.includes('内收')) return { adductors: 1 };
  if (n.includes('髋外展') || n.includes('臀')) return { glutes: 1, hamstrings: 0.4 };
  if (n.includes('腿弯举')) return { hamstrings: 1 };
  if (n.includes('腿屈伸')) return { quads: 1 };
  if (n.includes('硬拉')) return { hamstrings: 1, glutes: 0.75, lower_back: 0.5 };
  if (n.includes('深蹲') || n.includes('倒蹬') || n.includes('箭步') || n.includes('分腿蹲')) {
    return { quads: 1, glutes: 0.75, hamstrings: 0.3 };
  }
  if (n.includes('山羊挺身') || n.includes('背伸')) return { lower_back: 1, glutes: 0.6 };
  if (n.includes('卧推') || n.includes('推胸') || n.includes('夹胸')) {
    return { chest: 1, triceps: 0.4, shoulders_front: 0.35 };
  }
  if (n.includes('反向飞鸟') || n.includes('后束') || n.includes('面拉') || n.includes('俯身飞鸟')) {
    return { shoulders_rear: 1, back: 0.35 };
  }
  if (n.includes('飞鸟')) return { chest: 1, shoulders_front: 0.3 };
  if (n.includes('推肩') || n.includes('推举') || n.includes('侧平举') || n.includes('前平举')) {
    return { shoulders_front: 1, triceps: 0.35 };
  }
  if (n.includes('臂屈伸') || n.includes('下压') && !n.includes('直臂')) {
    return { triceps: 1 };
  }
  if (n.includes('正握') || n.includes('正手') || n.includes('腕')) {
    return { forearms: 1, biceps: 0.5 };
  }
  if (n.includes('弯举')) return { biceps: 1, forearms: 0.3 };
  if (n.includes('引体') || n.includes('下拉') || n.includes('划船') || n.includes('直臂下压')) {
    return { back: 1, biceps: 0.4, shoulders_rear: 0.3 };
  }
  if (n.includes('卷腹') || n.includes('抬腿') || n.includes('平板') || n.includes('死虫') || n.includes('核心')) {
    return { core: 1 };
  }
  if (n.includes('俯卧撑')) return { chest: 0.9, triceps: 0.7, shoulders_front: 0.35 };
  return {};
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 跑步记录折算为下肢肌群刺激量。 */
export function musclesForRun(run: Run): { weights: MuscleWeights; baseLoad: number } {
  const durMin = run.durationS / 60;
  if (run.surface === 'trail') {
    const elevBonus = (run.elevationGainM ?? 0) / 220;
    const baseLoad = clamp(durMin / 14 + elevBonus, 1.5, 9);
    return {
      baseLoad,
      weights: { quads: 1.0, glutes: 0.9, calves: 1.0, hamstrings: 0.65, core: 0.3 },
    };
  }
  const baseLoad = clamp(durMin / 12, 1.0, 6.5);
  return {
    baseLoad,
    weights: { calves: 1.0, quads: 0.8, hamstrings: 0.65, glutes: 0.5, core: 0.25 },
  };
}

/** 训记无动作明细的 Apple Health 力量/有氧条目折算。 */
export function musclesForCardioOrAh(session: TrainingSession): { weights: MuscleWeights; baseLoad: number } {
  const durMin = session.durationS / 60;
  const t = session.title;
  const act = session.activity ?? '';

  if (session.kind === 'strength') {
    if (t.includes('核心') || act === 'CoreTraining') {
      return { baseLoad: clamp(durMin / 10, 2, 6), weights: { core: 1.0, lower_back: 0.4 } };
    }
    return {
      baseLoad: clamp(durMin / 12, 2, 6),
      weights: { core: 0.7, quads: 0.65, glutes: 0.65, back: 0.5, shoulders_front: 0.45 },
    };
  }

  if (session.kind === 'xunji_run' || t.includes('跑步')) {
    return {
      baseLoad: clamp(durMin / 12, 1.0, 6.5),
      weights: { calves: 1.0, quads: 0.8, hamstrings: 0.65, glutes: 0.5, core: 0.25 },
    };
  }
  if (t.includes('楼梯')) {
    return {
      baseLoad: clamp(durMin / 10, 0.4, 5),
      weights: { glutes: 0.9, quads: 0.9, calves: 0.85 },
    };
  }
  if (t.includes('远足') || act === 'Hiking') {
    return {
      baseLoad: clamp(durMin / 18, 1.0, 5.5),
      weights: { quads: 0.85, glutes: 0.85, calves: 0.85, hamstrings: 0.55 },
    };
  }
  if (t.includes('自行车') || t.includes('椭圆') || act === 'Cycling' || act === 'Elliptical') {
    return {
      baseLoad: clamp(durMin / 12, 0.5, 4),
      weights: { quads: 1.0, glutes: 0.6, calves: 0.5 },
    };
  }
  if (t.includes('步行') || act === 'Walking') {
    return {
      baseLoad: clamp(durMin / 35, 0.25, 1.5),
      weights: { calves: 0.5, quads: 0.35, glutes: 0.3 },
    };
  }
  return { baseLoad: clamp(durMin / 20, 0.4, 2.5), weights: { quads: 0.5, calves: 0.5 } };
}

export interface MuscleContribution {
  name: string;
  kind: 'strength' | 'run' | 'cardio';
  score: number;
  count: number; // 组数或次数
}

export interface MuscleLoad {
  id: MuscleId;
  score: number; // 总加权刺激量（力量有效组数 + 可选有氧折算）
  strengthSets: number; // 纯力量加权有效组数
  cardioLoad: number; // 跑步/有氧加权刺激量
  volumeKg: number;
  dates: Set<string>;
  contributions: MuscleContribution[];
}

export type MuscleLoadMap = Record<MuscleId, MuscleLoad>;

function emptyLoadMap(): MuscleLoadMap {
  const m = {} as MuscleLoadMap;
  for (const id of ALL_MUSCLES) {
    m[id] = {
      id,
      score: 0,
      strengthSets: 0,
      cardioLoad: 0,
      volumeKg: 0,
      dates: new Set<string>(),
      contributions: [],
    };
  }
  return m;
}

function addContrib(
  bucket: MuscleLoad,
  name: string,
  kind: 'strength' | 'run' | 'cardio',
  score: number,
  count: number,
): void {
  const existing = bucket.contributions.find((c) => c.name === name && c.kind === kind);
  if (existing) {
    existing.score += score;
    existing.count += count;
  } else {
    bucket.contributions.push({ name, kind, score, count });
  }
}

/** 汇总指定日期列表的肌群刺激分布。 */
export function computeMuscleLoads(dates: string[], includeCardio = true): MuscleLoadMap {
  const map = emptyLoadMap();

  for (const ds of dates) {
    const keepRunExists = hasKeepRun(ds);

    // 1. Keep 跑步记录
    if (includeCardio) {
      const runRec = records.get(ds);
      if (runRec) {
        for (const r of runRec.runs) {
          const { weights, baseLoad } = musclesForRun(r);
          const label = r.name || (r.surface === 'trail' ? '越野跑' : '路跑');
          for (const [mid, w] of Object.entries(weights) as [MuscleId, number][]) {
            const delta = baseLoad * w;
            const b = map[mid];
            b.score += delta;
            b.cardioLoad += delta;
            b.dates.add(ds);
            addContrib(b, label, 'run', delta, 1);
          }
        }
      }
    }

    // 2. 训记力量 & 有氧
    const td = trainingRecords.get(ds);
    if (!td) continue;

    for (const s of td.sessions) {
      if (s.kind === 'strength') {
        const moves = s.movements ?? [];
        if (moves.length > 0) {
          for (const m of moves) {
            const weights = musclesForMovement(m.name);
            const entries = Object.entries(weights) as [MuscleId, number][];
            if (!entries.length) continue;

            // 计算有效工作组数（若全部为热身组且已完成，按 0.35 计入激活）
            const mult = m.singleSide ? 2 : 1;
            let workSets = 0;
            let warmupDone = 0;
            let mvVol = 0;
            for (const st of m.sets) {
              if (!st.done) continue;
              if (st.type === '热') {
                warmupDone += 1;
              } else {
                workSets += 1;
                if ((st.w ?? 0) > 0 && (st.r ?? 0) > 0) {
                  mvVol += (st.w ?? 0) * (st.r ?? 0) * mult;
                }
              }
            }
            const effSets = workSets > 0 ? workSets : warmupDone * 0.35;
            if (effSets <= 0) continue;

            for (const [mid, w] of entries) {
              const delta = effSets * w;
              const b = map[mid];
              b.score += delta;
              b.strengthSets += delta;
              b.volumeKg += mvVol * w;
              b.dates.add(ds);
              addContrib(b, m.name, 'strength', delta, workSets || warmupDone);
            }
          }
        } else {
          // Apple Health 功能性力量/核心训练
          const { weights, baseLoad } = musclesForCardioOrAh(s);
          for (const [mid, w] of Object.entries(weights) as [MuscleId, number][]) {
            const delta = baseLoad * w;
            const b = map[mid];
            b.score += delta;
            b.strengthSets += delta;
            b.dates.add(ds);
            addContrib(b, s.title, 'strength', delta, 1);
          }
        }
      } else if (includeCardio) {
        if (s.kind === 'xunji_run' && keepRunExists) continue;
        const { weights, baseLoad } = musclesForCardioOrAh(s);
        for (const [mid, w] of Object.entries(weights) as [MuscleId, number][]) {
          const delta = baseLoad * w;
          const b = map[mid];
          b.score += delta;
          b.cardioLoad += delta;
          b.dates.add(ds);
          addContrib(b, s.title, 'cardio', delta, 1);
        }
      }
    }
  }

  for (const id of ALL_MUSCLES) {
    const b = map[id];
    b.score = Math.round(b.score * 10) / 10;
    b.strengthSets = Math.round(b.strengthSets * 10) / 10;
    b.cardioLoad = Math.round(b.cardioLoad * 10) / 10;
    b.volumeKg = Math.round(b.volumeKg);
    b.contributions.sort((a, c) => c.score - a.score);
  }
  return map;
}

export type RecoveryStatus = 'fatigued' | 'recovering' | 'ready' | 'stale';

export interface MuscleRecoveryInfo {
  id: MuscleId;
  status: RecoveryStatus;
  recoveryPct: number; // 0..100
  hoursAgo: number | null;
  daysAgo: number | null;
  lastDate: string | null;
  lastScore: number;
  lastSources: string[];
}

export type MuscleRecoveryMap = Record<MuscleId, MuscleRecoveryInfo>;

/** 计算截至当前（或指定基准日）各肌群的疲劳/恢复状态。 */
export function computeMuscleRecovery(
  includeCardio = true,
  refDate: Date = new Date(),
): MuscleRecoveryMap {
  const refMs = refDate.getTime();
  const refDayStr = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}-${String(
    refDate.getDate(),
  ).padStart(2, '0')}`;

  const datesDesc = allActivityDates()
    .filter((d) => d <= refDayStr)
    .reverse();

  const result = {} as MuscleRecoveryMap;
  for (const id of ALL_MUSCLES) {
    result[id] = {
      id,
      status: 'stale',
      recoveryPct: 100,
      hoursAgo: null,
      daysAgo: null,
      lastDate: null,
      lastScore: 0,
      lastSources: [],
    };
  }

  const found = new Set<MuscleId>();
  for (const ds of datesDesc) {
    if (found.size === ALL_MUSCLES.length) break;
    const dayMap = computeMuscleLoads([ds], includeCardio);

    // 尽量用当天最晚的 startMs 估算训练时间，否则按当天 18:00 估算
    const td = trainingRecords.get(ds);
    let sessionMs = new Date(`${ds}T18:00:00`).getTime();
    if (td && td.sessions.length) {
      const latest = Math.max(...td.sessions.map((s) => (s.startMs ?? 0) + s.durationS * 1000));
      if (latest > 0) sessionMs = latest;
    }
    const hoursAgo = Math.max(1, (refMs - sessionMs) / 3600000);
    const daysAgo = Math.max(
      0,
      Math.round(
        (new Date(`${refDayStr}T00:00:00`).getTime() - new Date(`${ds}T00:00:00`).getTime()) /
          86400000,
      ),
    );

    for (const id of ALL_MUSCLES) {
      if (found.has(id)) continue;
      const load = dayMap[id];
      if (load.score < 0.7) continue; // 忽略极轻微顺带刺激
      found.add(id);

      const windowH = MUSCLE_META[id].recoveryHours;
      // 刺激量较大（>8 组）略微延长恢复窗 15%
      const adjWindow = load.score >= 8 ? windowH * 1.15 : windowH;
      const ratio = hoursAgo / adjWindow;
      const pct = Math.min(100, Math.round(ratio * 100));

      let status: RecoveryStatus;
      if (daysAgo > 7) status = 'stale';
      else if (ratio < 0.45) status = 'fatigued';
      else if (ratio < 1.0) status = 'recovering';
      else status = 'ready';

      result[id] = {
        id,
        status,
        recoveryPct: pct,
        hoursAgo: Math.round(hoursAgo),
        daysAgo,
        lastDate: ds,
        lastScore: load.score,
        lastSources: load.contributions.slice(0, 4).map((c) => c.name),
      };
    }
  }
  return result;
}

/** 判断某动作名是否涉及指定肌群。 */
export function movementHitsMuscle(name: string, muscle: MuscleId): boolean {
  const w = musclesForMovement(name);
  return (w[muscle] ?? 0) > 0;
}

/** 判断某跑步记录是否涉及指定肌群。 */
export function runHitsMuscle(run: Run, muscle: MuscleId): boolean {
  const { weights } = musclesForRun(run);
  return (weights[muscle] ?? 0) > 0;
}

/** 判断某有氧/AH 记录是否涉及指定肌群。 */
export function sessionHitsMuscle(session: TrainingSession, muscle: MuscleId, includeCardio = true): boolean {
  if (session.kind === 'strength') {
    const moves = session.movements ?? [];
    if (moves.length > 0) {
      return moves.some((m) => movementHitsMuscle(m.name, muscle) && m.sets.some((st) => st.done));
    }
    const { weights } = musclesForCardioOrAh(session);
    return (weights[muscle] ?? 0) > 0;
  }
  if (!includeCardio) return false;
  const { weights } = musclesForCardioOrAh(session);
  return (weights[muscle] ?? 0) > 0;
}

/** 推/拉比与前/后链比。 */
export function computeBalanceRatios(map: MuscleLoadMap): {
  push: number;
  pull: number;
  pushPullRatio: number | null;
  frontLegs: number;
  backLegs: number;
  frontBackRatio: number | null;
} {
  const push = map.chest.score + map.shoulders_front.score + map.triceps.score * 0.5;
  const pull = map.back.score + map.shoulders_rear.score + map.biceps.score * 0.5;
  const frontLegs = map.quads.score + map.adductors.score * 0.4;
  const backLegs = map.glutes.score + map.hamstrings.score + map.lower_back.score * 0.4;

  return {
    push: Math.round(push * 10) / 10,
    pull: Math.round(pull * 10) / 10,
    pushPullRatio: pull > 0.5 ? Math.round((push / pull) * 100) / 100 : null,
    frontLegs: Math.round(frontLegs * 10) / 10,
    backLegs: Math.round(backLegs * 10) / 10,
    frontBackRatio: backLegs > 0.5 ? Math.round((frontLegs / backLegs) * 100) / 100 : null,
  };
}
