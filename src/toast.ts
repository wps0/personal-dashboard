import {TOAST_MS, TOAST_WITH_UNDO_MS, UNDO_STEPS} from './config';
import {create} from 'zustand';
import type {AppData} from './model/types';
import {useStore} from './store';

interface Toast {
  id: number;
  message: string;
  action?: {label: string; run(): void};
  /** About undoing a change: on touch screens the undo bar says it instead. */
  undo?: boolean;
}

interface ToastState {
  toasts: Toast[];
  push(t: Omit<Toast, 'id'>): void;
  dismiss(id: number): void;
}

let nextId = 1;

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push: t => {
    const id = nextId++;
    // Keep the stack short: newest three.
    set({toasts: [...get().toasts.slice(-2), {...t, id}]});
    window.setTimeout(
      () => get().dismiss(id),
      t.action ? TOAST_WITH_UNDO_MS : TOAST_MS,
    );
  },
  dismiss: id => set({toasts: get().toasts.filter(t => t.id !== id)}),
}));

export function toast(message: string, action?: Toast['action']) {
  useToasts.getState().push({message, action});
}

/** One undoable step: the data just before and just after it. */
export interface Step {
  message: string;
  before: AppData;
  after: AppData;
}

const history: Step[] = [];

/** The steps undone, which can be redone, the next one last. */
const undone: Step[] = [];

/**
 * The latest step done, undone or redone, quiet ones too, for the undo bar on
 * touch screens (components/undo_bar.tsx): there's no Ctrl+Z there. Null once
 * it's dismissed.
 */
export const useLastStep = create<{step: Step | null}>()(() => ({step: null}));

export function dismissLastStep() {
  useLastStep.setState({step: null});
}

/** Undoes `step`, which must still be the latest one. */
export function undoStep(step: Step) {
  if (history[history.length - 1] !== step) {
    dismissLastStep();
    toast('Can’t undo: something changed since');
    return;
  }
  history.pop();
  restore(step);
}

/**
 * Undoes the most recent step (Ctrl+Z). A step is only undone while the data is
 * exactly what it left behind, so undo can never drop a later edit. Undoing
 * several steps in a row works because each undo restores the previous step's
 * "after".
 */
export function undoLast(): boolean {
  const step = history.pop();
  if (!step) {
    toast('Nothing to undo');
    return false;
  }
  return restore(step);
}

function restore(step: Step): boolean {
  if (useStore.getState().data !== step.after) {
    dismissLastStep();
    history.length = 0; // older steps are stale too
    toast('Can’t undo: something changed since');
    return false;
  }
  // A new change since the last undo: what was undone before it is stale.
  if (undone.at(-1)?.before !== step.after) undone.length = 0;
  undone.push(step);
  show(step, step.before, `Undone: ${step.message}`);
  return true;
}

/**
 * Redoes the step undone last (Ctrl+Shift+Z). Like an undo, only while the
 * data is exactly what the undo left behind, so it can't drop a later edit.
 */
export function redoLast(): boolean {
  const step = undone.pop();
  if (!step) {
    toast('Nothing to redo');
    return false;
  }
  if (useStore.getState().data !== step.before) {
    dismissLastStep();
    undone.length = 0;
    toast('Can’t redo: something changed since');
    return false;
  }
  history.push(step);
  show(step, step.after, `Redone: ${step.message}`);
  return true;
}

function show(step: Step, data: AppData, message: string) {
  useStore.getState().replaceAll(data);
  useLastStep.setState({step});
  useToasts.getState().push({message, undo: true});
}

/**
 * Runs a change and makes it undoable, with Ctrl+Z or the toast's Undo button.
 * `quiet` records it without a toast, for frequent direct manipulation (drag,
 * resize, ticking off) where the result is already visible.
 */
export function withUndo(
  message: string,
  change: () => void,
  {quiet = false} = {},
) {
  const before = useStore.getState().data;
  change();
  const after = useStore.getState().data;
  if (before === after) return;
  const step = {message, before, after};
  history.push(step);
  if (history.length > UNDO_STEPS) history.shift();
  useLastStep.setState({step});
  if (quiet) return;
  useToasts.getState().push({
    message,
    undo: true,
    // The toast undoes its own step, which must still be the latest one.
    action: {label: 'Undo', run: () => undoStep(step)},
  });
}

/** For tests. */
export function clearHistory() {
  history.length = 0;
  undone.length = 0;
  dismissLastStep();
}
