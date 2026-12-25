/**
 * @fileoverview The climbing log's screens, in the address's hash
 * (#/progress), so the back button and reloads work.
 */

import {useSyncExternalStore} from 'react';

export type Route =
  | {name: 'today'}
  | {name: 'progress'}
  | {name: 'history'}
  | {name: 'settings'}
  | {name: 'place'; id: string}
  | {name: 'session'}
  | {name: 'summary'; id: string};

export function parse(hash: string): Route {
  const [first, id] = hash.replace(/^#\/?/, '').split('/');
  switch (first) {
    case 'progress':
      return {name: 'progress'};
    case 'history':
      return {name: 'history'};
    case 'settings':
      return {name: 'settings'};
    case 'session':
      return {name: 'session'};
    case 'place':
      return id
        ? {name: 'place', id: decodeURIComponent(id)}
        : {name: 'settings'};
    case 'summary':
      return id
        ? {name: 'summary', id: decodeURIComponent(id)}
        : {name: 'today'};
    default:
      return {name: 'today'};
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'today':
      return '#/';
    case 'place':
    case 'summary':
      return `#/${route.name}/${encodeURIComponent(route.id)}`;
    default:
      return `#/${route.name}`;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** The screen the address shows. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parse(hash);
}

/** Goes to `route` by changing the address's hash. */
export function navigate(route: Route) {
  // From a sheet, in place of its step: back is then the screen under it.
  if (onSheetStep()) location.replace(href(route));
  else location.hash = href(route);
}

/** What an open sheet's step in the history holds. */
const SHEET_STEP = {sheet: true};
let openSheets = 0;
/** Whether the step of a closed sheet is on its way out. */
let leaving = false;

function onSheetStep(): boolean {
  return (history.state as {sheet?: boolean} | null)?.sheet === true;
}

/** Takes a closed sheet's step out of the history, unless back did. */
function dropSheetStep() {
  if (openSheets || leaving || !onSheetStep()) return;
  leaving = true;
  const left = () => {
    leaving = false;
    // Another sheet opened meanwhile.
    if (openSheets) history.pushState(SHEET_STEP, '');
  };
  window.addEventListener('popstate', left, {once: true});
  history.back();
}

/**
 * Gives an open sheet a step of its own in the history, so going back calls
 * `onBack` and the screen stays. Call what it returns once it's closed.
 */
export function holdBack(onBack: () => void): () => void {
  openSheets++;
  if (!onSheetStep()) history.pushState(SHEET_STEP, '');
  const popped = () => {
    if (!onSheetStep()) onBack();
  };
  window.addEventListener('popstate', popped);
  return () => {
    window.removeEventListener('popstate', popped);
    openSheets--;
    // Later: strict mode opens it again at once.
    queueMicrotask(dropSheetStep);
  };
}
