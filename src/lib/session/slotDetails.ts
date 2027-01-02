import { isBoulderKind, BOULDER_KIND_LABEL } from "../exercise/boulderKind";
import { formatWeight, displayWeight } from '../units';
import { trainingState } from '../state.svelte';
import type { ExerciseSlot, ExerciseValues, ParameterBlock } from '../types';
import { slotValues } from '../exerciseSlot';
import { estimateSlotDuration } from '../planning/sessionDuration';
import { paramLabel, formatCustomValue, customParam } from '../exercise/valueDefs';
import { paramsWithValues } from '../exercise/valueParams';
import { restSeconds } from '../exercise/rest';
import { formatPerSet, hasPerSet } from '../exercise/setRows';
import { plannedConditionsText, resultForSlot, resultText } from '../benchmarks/testSlot';
import { formatMinutes } from '../format';

/** A weight (or a weight per set: "60 / 70 / 80 kg") for display, in the chosen unit. */
function weightText(v: ExerciseValues): string | undefined {
  const unit = trainingState.units.weight;
  const text = formatPerSet(v, 'weight', (n) => String(Math.round(displayWeight(n, unit) * 10) / 10));
  return text === undefined ? undefined : `${text} ${unit}`;
}

/** A test slot in words: its result if one is recorded, else the conditions it is planned under. */
function testSummary(slot: ExerciseSlot): string {
  const type = trainingState.benchmarkTypes.find((t) => t.id === slot.test?.typeId);
  const done = resultForSlot(trainingState.benchmarks, slot.id);
  if (done) return resultText(done, type, trainingState.valueDefs, trainingState.units.weight);
  return plannedConditionsText(slot, type, trainingState.valueDefs, trainingState.units.weight) || 'Result to record';
}

/** A one-line summary of what a slot asks for, for the collapsed rows. */
export function slotSummary(slot: ExerciseSlot): string {
  if (slot.test) return testSummary(slot);
  const v = slotValues(slot);
  const parts: string[] = [];
  const reps = formatPerSet(v, 'reps');
  if (v.sets) parts.push(`${v.sets}${reps ? `×${reps}` : Number(v.sets) === 1 ? ' set' : ' sets'}`);
  else if (reps) parts.push(`${reps} reps`);
  if (v.weight) parts.push(weightText(v) ?? formatWeight(v.weight, trainingState.units.weight));
  if (v.minGrade) parts.push(v.maxGrade && v.maxGrade !== v.minGrade ? `${v.minGrade}–${v.maxGrade}` : v.minGrade);
  // A circuit member's own estimate counts its own set rests, which the
  // circuit replaces - its time only means something as part of the group.
  if (slot.groupId && v.timeOn) parts.push(`${v.timeOn} s${v.repLabel === 'Side' || v.repLabel === 'Arm' || v.repLabel === 'Leg' ? ` per ${v.repLabel.toLowerCase()}` : ''}`); // a member's one set: how long it runs
  if (slot.groupId && typeof v.restAfter === 'number') parts.push(`${v.restAfter} s rest`);
  const mins = slot.groupId ? undefined : estimateSlotDuration(slot, trainingState.learnedDurations);
  if (mins) parts.push(`${mins}m`);
  return parts.join(' · ');
}

/**
 * Everything an exercise asks for, as label/value pairs - the prescription
 * by default, or whichever `values` bucket is passed (a completed session
 * shows what was logged). `inGroup` leaves out the rest between sets,
 * which a circuit decides for its members.
 */
export function detailPairs(
  slot: ExerciseSlot,
  values?: ExerciseValues,
  { inGroup = false }: { inGroup?: boolean } = {},
): DetailPair[] {
  if (slot.test) {
    const type = trainingState.benchmarkTypes.find((t) => t.id === slot.test?.typeId);
    const planned = plannedConditionsText(slot, type, trainingState.valueDefs, trainingState.units.weight);
    const done = resultForSlot(trainingState.benchmarks, slot.id);
    return [
      ...(planned ? [{ label: 'Conditions', value: planned }] : []),
      { label: 'Result', value: done ? resultText(done, type, trainingState.valueDefs, trainingState.units.weight) : 'Not recorded yet' },
    ];
  }
  const v = values ?? slot.prescribed ?? slotValues(slot);
  const params = paramsWithValues(
    slot.activeParameters ?? trainingState.exerciseTypes.find((t) => t.id === slot.typeId)?.parameters ?? [],
    v,
  );
  const pairs: DetailPair[] = [];
  const push = (param: ParameterBlock, value: unknown, suffix = '', shortSuffix?: string) => {
    if (!params.includes(param)) return;
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value) && value.length === 0) return;
    pairs.push({
      key: param,
      label: paramLabel(param, trainingState.valueDefs),
      value: `${Array.isArray(value) ? value.join(', ') : value}${suffix}`,
      ...(shortSuffix ? { short: `${Array.isArray(value) ? value.join(', ') : value}${shortSuffix}` } : {}),
    });
  };
  if (params.includes('duration') && typeof v.duration === 'number' && v.duration > 0) pairs.push({ label: paramLabel('duration', trainingState.valueDefs), value: formatMinutes(v.duration) });
  push('sets', v.sets);
  push('reps', v.reps);
  { const w = weightText(v); if (params.includes('weight') && w) pairs.push({ label: paramLabel('weight', trainingState.valueDefs), value: w }); }
  if (hasPerSet(v)) for (const [key, label, suffix] of [['timeOn', 'timeOn', ' s'], ['boardAngle', 'boardAngle', '°']] as const) { const t = formatPerSet(v, key); if (t && t.includes('/') && params.includes(label)) { const i = pairs.findIndex((p) => p.label === paramLabel(label, trainingState.valueDefs)); if (i >= 0) pairs[i] = { ...pairs[i], value: t + suffix }; } }
  push('holdSize', v.holdSize, ' mm');
  push('holdType', v.holdType);
  push('timeOn', v.timeOn, ' s', ' s on');
  // In a circuit/superset the group decides the rest between sets, so a
  // member's own set rest is left out rather than shown as if it applied.
  const setRestOnly = inGroup && restSeconds(v).betweenReps === 0;
  if (!setRestOnly) push('timeOff', v.timeOff, ' s', ' s off');
  if (!inGroup) push('restTime', v.timeBetweenSets, ' s', ' s rest');
  if (inGroup && typeof v.restAfter === 'number') pairs.push({ label: 'Rest after it', value: `${v.restAfter} s`, short: `${v.restAfter} s rest after` });
  // A pacer's cadence is minutes per problem: "every 4m", not "4 cadence".
  if (params.includes('cadence') && typeof v.cadence === 'number' && v.cadence > 0) pairs.push({ key: 'cadence', label: 'Pace', value: `a problem every ${formatMinutes(v.cadence)}` });
  push('distance', v.distance, ' km');
  push('boardType', v.boardType);
  push('boardAngle', v.boardAngle, '°');
  push('climbingStyle', v.climbingStyle);
  if (isBoulderKind(v.boulderKind)) pairs.push({ label: 'Kind', value: BOULDER_KIND_LABEL[v.boulderKind] });
  push('leadStyle', v.leadStyle);
  push('mobilityType', v.mobilityType);
  push('movesPerRoute', v.movesPerRoute);
  push('bodyweightPercent', v.bodyweightPercent, '%', '% BW');
  push('maxWeightPercent', v.maxWeightPercent, '%', '% max');
  push('routeDifficulty', v.routeDifficulty);
  if (params.includes('difficulty') && typeof v.difficulty === 'number') pairs.push({ key: 'difficulty', label: 'RPE', value: String(v.difficulty), short: `RPE ${v.difficulty}` });
  // The athlete's own value types: shown whenever there is a value, archived or not - archiving only stops new use.
  for (const def of trainingState.valueDefs) {
    const text = formatCustomValue(def, v.custom?.[def.id]);
    if (text && params.includes(customParam(def.id))) pairs.push({ label: def.name, value: text });
  }
  if (params.includes('grades') || params.includes('boulderingGrades') || params.includes('routeGrades')) {
    if (v.minGrade) {
      pairs.push({
        label: 'Grades',
        value: v.maxGrade && v.maxGrade !== v.minGrade ? `${v.minGrade}–${v.maxGrade}` : v.minGrade,
      });
    }
  }
  return pairs;
}

/** What was done, in one short line - "3×5 · 12 kg", "20 mm · 7 s · +15%" - for the "Last time" hint. */
export function valuesLine(v: ExerciseValues): string {
  const parts: string[] = [];
  const reps = formatPerSet(v, 'reps')?.replace(/ \/ /g, '/');
  if (v.sets) parts.push(`${v.sets}${reps ? `×${reps}` : Number(v.sets) === 1 ? ' set' : ' sets'}`);
  else if (reps) parts.push(`${reps} reps`);
  if (v.weight) parts.push(weightText(v) ?? formatWeight(v.weight, trainingState.units.weight));
  if (v.bodyweightPercent) parts.push(`${v.bodyweightPercent}% BW`);
  if (v.maxWeightPercent) parts.push(`${v.maxWeightPercent}% max`);
  if (v.holdSize) parts.push(`${v.holdSize} mm`);
  if (v.timeOn) parts.push(`${v.timeOn} s`);
  if (v.minGrade) parts.push(v.maxGrade && v.maxGrade !== v.minGrade ? `${v.minGrade}–${v.maxGrade}` : v.minGrade);
  if (v.distance) parts.push(`${v.distance} km`);
  if (v.duration && parts.length === 0) parts.push(formatMinutes(v.duration));
  if (typeof v.difficulty === 'number') parts.push(`felt ${v.difficulty}/10`);
  return parts.join(' · ');
}

/**
 * One label/value of an exercise. `key` names the value (a parameter) when there is one; `short` is how the value
 * reads on its own, in a line without labels ("RPE 6"), when the value alone would not say what it is.
 */
export type DetailPair = { label: string; value: string; key?: string; short?: string };

const BARE_NUMBER = /^[\d.,]+$/;

/**
 * The values as parts of one line, each readable without its label: a bare number keeps its label ("12 reps",
 * "3 sets"), a `short` form is used where there is one ("RPE 6"), and a timed hold's count and time read as one
 * ("2 × 20 s": reps, or sets when there are no reps, times the time on).
 */
export function detailParts(pairs: DetailPair[]): string[] {
  const num = (key: string) => pairs.find((p) => p.key === key && BARE_NUMBER.test(p.value.trim()));
  const time = pairs.find((p) => p.key === 'timeOn' && /^[\d.,]+ s$/.test(p.value.trim()));
  const count = time ? num('reps') ?? num('sets') : undefined;
  const parts: string[] = [];
  for (const p of pairs) {
    if (count && p === time) continue;
    if (count && p === count) { parts.push(`${p.value.trim()} × ${time!.value.trim()}`); continue; }
    const value = p.value.trim();
    parts.push(p.short ?? (BARE_NUMBER.test(value) ? `${value} ${value === '1' && p.key === 'sets' ? 'set' : p.label.toLowerCase()}` : value));
  }
  return parts;
}

/**
 * A finished session's few short values as one line ("60 min · 6A–7A · Power"), or null when they need the grid
 * (many, or long). See `detailParts` for how each value reads.
 */
export function compactDetails(pairs: DetailPair[], maxPairs = 4, maxChars = 48): string | null {
  if (pairs.length === 0 || pairs.length > maxPairs) return null;
  const line = detailParts(pairs).join(" · ");
  return line.length <= maxChars ? line : null;
}
