import {unreachable} from '../unreachable';
import {HistoryView} from './history_view';
import {PlaceView} from './place_view';
import {ProgressView} from './progress_view';
import {useRoute} from './router';
import {SessionView} from './session_view';
import {SettingsView} from './settings_view';
import {SummaryView} from './summary_view';
import {TodayView} from './today_view';
import {useWide} from './ui';

export function App() {
  const route = useRoute();
  const wide = useWide();
  switch (route.name) {
    case 'today':
      return <TodayView />;
    case 'progress':
      return <ProgressView />;
    case 'history':
      return <HistoryView />;
    case 'settings':
      return <SettingsView />;
    case 'place':
      return <PlaceView id={route.id} />;
    case 'session':
      return <SessionView />;
    case 'summary':
      // Beside the list, with room for both.
      return wide ? (
        <HistoryView id={route.id} />
      ) : (
        <SummaryView id={route.id} />
      );
    default:
      return unreachable(route);
  }
}
