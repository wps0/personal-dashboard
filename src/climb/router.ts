/**
 * @fileoverview The climbing log's screens, in the address's hash
 * (#/progress), so the back button and reloads work.
 */

import {useSyncExternalStore} from 'react';
import {flushSync} from 'react-dom';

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
  // A new screen comes in as a view transition where the browser has them
  // (climb.css): the tab's pill slides over, the rest cross-fades.
  const changed = () => {
    if ('startViewTransition' in document)
      document.startViewTransition(() => flushSync(onChange));
    else onChange();
  };
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
}

/** The screen the address shows. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parse(hash);
}

/** Goes to `route` by changing the address's hash. */
export function navigate(route: Route) {
  location.hash = href(route);
}
