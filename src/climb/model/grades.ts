/**
 * @fileoverview Bouldering grades: Font (6A, 6B+…) and V (V3, V4…), their
 * order, the conversion between them, and the range of logging buttons.
 */

import {create} from '@bufbuild/protobuf';
import {CLIMB_BUTTONS_FONT, CLIMB_BUTTONS_V} from '../../config';
import * as pb from '../../gen/climb/climb_pb';
import type {Grade, Settings} from './data';

/** A grade scale: the case of a Grade's oneof. */
export type GradeSystem = 'font' | 'v';
export const GradeSystem = {FONT: 'font', V: 'v'} as const;

/** A scale's grades as labels, and the enum numbers they're stored as. */
interface Scale {
  /** Easiest first: the order climb.proto lists them in. */
  labels: readonly string[];
  numbers: ReadonlyMap<string, number>;
  byNumber: ReadonlyMap<number, string>;
}

/** An enum's grades: "FONT_GRADE_6A_PLUS" is "6A+". */
function scaleOf(
  values: readonly {name: string; number: number}[],
  prefix: string,
  shown: string,
): Scale {
  const graded = values.filter(v => v.number > 0);
  const label = (name: string) =>
    shown + name.slice(prefix.length).replace('_PLUS', '+');
  return {
    labels: graded.map(v => label(v.name)),
    numbers: new Map(graded.map(v => [label(v.name), v.number])),
    byNumber: new Map(graded.map(v => [v.number, label(v.name)])),
  };
}

const SCALES: Record<GradeSystem, Scale> = {
  font: scaleOf(pb.FontGradeSchema.values, 'FONT_GRADE_', ''),
  v: scaleOf(pb.VGradeSchema.values, 'V_GRADE_', 'V'),
};

/** Font grades, easiest first. */
export const FONT = SCALES.font.labels;

/** V grades, easiest first: VB, V0, V0+, V1… */
export const V = SCALES.v.labels;

/**
 * The V grade of each Font grade (the table in docs/climbing.md). The
 * sources agree on the ends and differ in the middle, so a converted grade
 * is shown with "≈".
 */
const FONT_TO_V: Readonly<Record<string, string>> = {
  '3': 'VB',
  '4': 'V0',
  '4+': 'V0',
  '5': 'V1',
  '5+': 'V2',
  '6A': 'V3',
  '6A+': 'V3',
  '6B': 'V4',
  '6B+': 'V4',
  '6C': 'V5',
  '6C+': 'V5',
  '7A': 'V6',
  '7A+': 'V7',
  '7B': 'V8',
  '7B+': 'V8',
  '7C': 'V9',
  '7C+': 'V10',
  '8A': 'V11',
  '8A+': 'V12',
  '8B': 'V13',
  '8B+': 'V14',
  '8C': 'V15',
  '8C+': 'V16',
  '9A': 'V17',
};

/** The grades of `system`, easiest first. */
export function scale(system: GradeSystem): readonly string[] {
  return SCALES[system].labels;
}

/**
 * The grade a chart counts `label` under: a V grade's "+" goes with it (V4+
 * under V4). Font's "+" grades are grades of their own.
 */
export function levelOf(label: string, system: GradeSystem): string {
  return system === 'v' && label.endsWith('+') ? label.slice(0, -1) : label;
}

/** A grade as stored, from its scale and label ("6B+"). */
export function gradeOf(system: GradeSystem, label: string): Grade {
  const value = SCALES[system].numbers.get(label) ?? 0;
  return create(pb.GradeSchema, {
    scale:
      system === 'v'
        ? {case: 'v', value: value as pb.VGrade}
        : {case: 'font', value: value as pb.FontGrade},
  });
}

/** A grade's scale; Font if unset. */
export function systemOfGrade(grade: Grade | undefined): GradeSystem {
  return grade?.scale.case === 'v' ? 'v' : 'font';
}

/** A grade's label ("6B+"); '' if unset or unknown. */
export function labelOf(grade: Grade | undefined): string {
  if (!grade?.scale.case) return '';
  return SCALES[grade.scale.case].byNumber.get(grade.scale.value) ?? '';
}

/** `label` (of `from`) in `to`: itself, or the nearest by the table. */
export function convert(
  label: string,
  from: GradeSystem,
  to: GradeSystem,
): string {
  if (from === to) return label;
  if (to === 'v') return FONT_TO_V[label] ?? label;
  // V to Font: the easiest Font grade with that V grade; for V4+, the
  // hardest with V4.
  const plus = label.endsWith('+');
  const v = plus ? label.slice(0, -1) : label;
  const fonts = FONT.filter(f => FONT_TO_V[f] === v);
  return (plus ? fonts.at(-1) : fonts[0]) ?? label;
}

/** Where `grade` sits on `system`'s scale (converted if it's in the other); -1 if unknown. */
export function rankOf(grade: Grade | undefined, system: GradeSystem): number {
  const label = labelOf(grade);
  if (!label) return -1;
  return scale(system).indexOf(convert(label, systemOfGrade(grade), system));
}

/** The scale the settings use: the button range's, Font by default. */
export function systemOf(settings: Settings): GradeSystem {
  return systemOfGrade(settings.buttonsFrom);
}

/**
 * The range of grade buttons, from and to, as labels: the settings' if both
 * are grades of one scale in order, else the default.
 */
export function buttonRange(settings: Settings): readonly [string, string] {
  const system = systemOf(settings);
  const all = scale(system);
  const from = labelOf(settings.buttonsFrom);
  const to = labelOf(settings.buttonsTo);
  const i = all.indexOf(from);
  const j = all.indexOf(to);
  if (i >= 0 && j >= i && systemOfGrade(settings.buttonsTo) === system)
    return [from, to];
  return system === 'v' ? CLIMB_BUTTONS_V : CLIMB_BUTTONS_FONT;
}

/** The default button range of a scale, as stored. */
export function defaultRange(system: GradeSystem): [Grade, Grade] {
  const [from, to] = system === 'v' ? CLIMB_BUTTONS_V : CLIMB_BUTTONS_FONT;
  return [gradeOf(system, from), gradeOf(system, to)];
}

/** The grades on the logging buttons, easiest first: those picked, else the range. */
export function buttons(settings: Settings): string[] {
  const system = systemOf(settings);
  const all = scale(system);
  const picked = new Set(
    settings.buttons.filter(g => systemOfGrade(g) === system).map(labelOf),
  );
  if (picked.size) return all.filter(g => picked.has(g));
  const [from, to] = buttonRange(settings);
  return all.slice(all.indexOf(from), all.indexOf(to) + 1);
}

/**
 * Settings that put `labels` (grades of `system`) on the logging buttons.
 * The range spans them, for versions of the app before picked buttons.
 */
export function pickedButtons(
  system: GradeSystem,
  labels: readonly string[],
): Pick<Settings, 'buttons' | 'buttonsFrom' | 'buttonsTo'> {
  const picked = scale(system).filter(g => labels.includes(g));
  return {
    buttons: picked.map(g => gradeOf(system, g)),
    buttonsFrom: gradeOf(system, picked[0]),
    buttonsTo: gradeOf(system, picked[picked.length - 1]),
  };
}
