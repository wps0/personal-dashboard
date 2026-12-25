import {useRef, useState, type ReactNode} from 'react';
import {VERSION_COMMIT_CHARS} from '../config';
import {BufferedInput} from '../components/buffered';
import {HoursInput} from '../components/hours_input';
import {AreaList} from '../components/area_list';
import {DEFAULT_WORK_LABEL} from '../model/work';
import {sampleData} from '../model/sample';
import {CalendarView, emptyData, Weekday} from '../model/types';
import {downloadBinary, downloadJson, importFile} from '../storage/storage';
import {useData, useStore} from '../store';
import {withUndo} from '../toast';
import {useGoogle} from '../google/auth';
import {CapacitySettings} from './capacity_settings';
import {DriveSyncSettings} from '../components/drive_sync_settings';
import {GoogleSettings} from '../components/google_settings';
import {UsosSettings} from '../components/usos_settings';
import {install, useInstall} from '../pwa';
import {GeminiSettings} from '../components/gemini_settings';
import {Select} from '../components/ui/select';
import {usePhoneNav, type PhoneNav} from '../nav';

const CAL_VIEW_OPTIONS = [
  {value: CalendarView.DAY, label: 'Day'},
  {value: CalendarView.THREE_DAY, label: '3 days'},
  {value: CalendarView.WEEK, label: 'Week'},
  {value: CalendarView.MONTH, label: 'Month'},
];

const WEEK_STARTS = [
  {value: Weekday.MONDAY, label: 'Monday'},
  {value: Weekday.TUESDAY, label: 'Tuesday'},
  {value: Weekday.WEDNESDAY, label: 'Wednesday'},
  {value: Weekday.THURSDAY, label: 'Thursday'},
  {value: Weekday.FRIDAY, label: 'Friday'},
  {value: Weekday.SATURDAY, label: 'Saturday'},
  {value: Weekday.SUNDAY, label: 'Sunday'},
];

const EVENT_LENGTHS = [15, 30, 45, 60, 90, 120].map(m => ({
  value: String(m),
  label: m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`,
}));

/** Whole-data replacements reach every synced device; say so before they happen. */
function everywhere() {
  return useGoogle.getState().driveSync
    ? ' Drive sync is on, so this applies to your other devices too.'
    : '';
}

/** Changes a setting, as a quiet undo step. */
function change(
  what: string,
  set: (store: ReturnType<typeof useStore.getState>) => void,
) {
  withUndo(`${what} changed`, () => set(useStore.getState()), {quiet: true});
}

export function SettingsView() {
  const data = useData();
  const {addArea, replaceAll} = useStore.getState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [newArea, setNewArea] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const importChosen = async (file: File) => {
    try {
      const parsed = importFile(new Uint8Array(await file.arrayBuffer()));
      if (
        confirm(`Replace all current data with "${file.name}"?${everywhere()}`)
      ) {
        replaceAll(parsed);
        setMessage(
          `Imported ${parsed.projects.length} projects, ${parsed.items.length} items.`,
        );
      }
    } catch (e) {
      setMessage(`Import failed: ${String(e)}`);
    }
  };

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-5 p-4">
        <Section
          title="Calendar"
          hint="How the calendar lays out weeks, and how events created by clicking it start out."
        >
          <label className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="w-full sm:w-48">Default event length</span>
            <Select
              value={String(data.settings.defaultEventMinutes)}
              onChange={v =>
                change('Default event length', s =>
                  s.setDefaultEventMinutes(Number(v)),
                )
              }
              options={EVENT_LENGTHS}
              className="w-36"
              ariaLabel="Default event length"
            />
            <span className="text-[12px] text-dim">
              Dragging on the calendar still selects any length.
            </span>
          </label>
          <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:mt-2">
            <span className="w-full sm:w-48">Default view</span>
            <Select
              value={data.settings.defaultCalendarView}
              onChange={v =>
                change('Default view', s => s.setDefaultCalendarView(v))
              }
              options={CAL_VIEW_OPTIONS}
              className="w-36"
              ariaLabel="Default calendar view"
            />
            <span className="text-[12px] text-dim">
              The calendar opens in this view whenever you come to it from
              another page.
            </span>
          </label>
          <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:mt-2">
            <span className="w-full sm:w-48">Week starts on</span>
            {/* Unset means Sunday. */}
            <Select<Weekday>
              value={data.settings.weekStart || Weekday.SUNDAY}
              onChange={v => change('Week start', s => s.setWeekStart(v))}
              options={WEEK_STARTS}
              className="w-36"
              ariaLabel="First day of the week"
            />
            <span className="text-[12px] text-dim">
              For the calendar and its mini months. The week journal always
              starts on Monday.
            </span>
          </label>
        </Section>

        <Section
          title="Google Calendar"
          hint="Show your Google calendars next to your plan. Read-only: the app never changes them."
        >
          <GoogleSettings />
        </Section>

        <Section
          title="Google Drive sync"
          hint="Use the dashboard on several devices, with your data in your own Google Drive."
        >
          <DriveSyncSettings />
        </Section>

        <Section
          title="USOS timetable"
          hint="Classes from your USOSweb timetable become tasks in their course’s project (set a course pattern in the project’s Details tab). You review new classes before they’re added."
        >
          <UsosSettings />
        </Section>

        <Section
          title="Gemini"
          hint="Used to turn a course description into class items (Import curriculum, in a project’s Details tab)."
        >
          <GeminiSettings />
        </Section>

        <Section
          title="Capacity"
          hint="How much time a day has for planned work: the day less reserved time and events, plus an adjustment."
        >
          <CapacitySettings />
        </Section>

        <Section
          title="Work log"
          hint="The Work page logs the time you actually worked, next to the planned work: reserved time with the label below."
        >
          <WorkSettings />
        </Section>

        <Section
          title="Areas"
          hint="Top-level groups for projects, listed in this order everywhere. Drag one by its grip to reorder. Deleting an area deletes its projects."
        >
          <AreaList areas={data.areas} projects={data.projects} />
          <form
            className="mt-2 flex gap-2"
            onSubmit={e => {
              e.preventDefault();
              const name = newArea.trim();
              if (name)
                withUndo(`Added “${name}”`, () => addArea(name), {quiet: true});
              setNewArea('');
            }}
          >
            <input
              className="field flex-1"
              placeholder="New area…"
              value={newArea}
              onChange={e => setNewArea(e.target.value)}
            />
            <button className="btn">Add</button>
          </form>
        </Section>

        <Section
          title="App"
          hint="Install the dashboard to open it like an app, in its own window (it also works offline after your first visit), and choose how a phone moves between pages."
        >
          <InstallApp />
          <PhoneNavSetting />
          <AppVersion />
        </Section>

        <Section
          title="Data"
          hint="Everything is stored in this browser (IndexedDB), and in Google Drive if sync is on. Export now and then as a backup: JSON is readable; protobuf is the exact stored form, the same as the file on Drive. Import takes either."
        >
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => downloadJson(data)}>
              Export JSON
            </button>
            <button className="btn" onClick={() => downloadBinary(data)}>
              Export protobuf
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              Import…
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.binpb,.pb,application/json,application/octet-stream"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void importChosen(f);
                e.target.value = '';
              }}
            />
            <button
              className="btn"
              onClick={() =>
                confirm(`Replace all data with sample data?${everywhere()}`) &&
                replaceAll(sampleData())
              }
            >
              Load sample data
            </button>
            <button
              className="btn hover:!border-danger hover:!text-danger"
              onClick={() =>
                confirm(
                  `Delete ALL data? Export first if unsure.${everywhere()}`,
                ) && replaceAll(emptyData())
              }
            >
              Reset everything
            </button>
          </div>
          {data.settings.usos.source.case === 'icalUrl' && (
            <p className="mt-2 text-[12px] text-dim">
              Exports include your personal USOS iCal link: share them with
              care.
            </p>
          )}
          {message && <p className="mt-2 text-dim">{message}</p>}
        </Section>
      </div>
    </div>
  );
}

function WorkSettings() {
  const target = useStore(s => s.data.settings.workTarget);
  const label = useStore(s => s.data.settings.workLabel);
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2">
        <span className="w-44 text-dim">Weekly target</span>
        <HoursInput
          value={target || undefined}
          optional
          placeholder="none"
          onChange={h =>
            change('Weekly target', s =>
              s.setWorkSettings({workTarget: h ?? 0}),
            )
          }
          className="field w-16"
        />
        <span className="text-dim">for weeks without their own</span>
      </label>
      <label className="flex items-center gap-2">
        <span className="w-44 text-dim">Planned work is labelled</span>
        <BufferedInput
          value={label}
          placeholder={DEFAULT_WORK_LABEL}
          aria-label="Planned work label"
          onCommit={v =>
            withUndo(
              'Work label changed',
              () => useStore.getState().setWorkSettings({workLabel: v.trim()}),
              {field: 'work label'},
            )
          }
          className="field w-40"
        />
      </label>
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  const id = `settings-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section
      aria-labelledby={id}
      className="rounded-xl border border-line bg-panel p-4 shadow-sm"
    >
      <header className="mb-4 border-b border-line pb-3">
        <h2 id={id} className="text-[15px] font-semibold text-strong">
          {title}
        </h2>
        <p className="mt-0.5 text-[12px] text-dim">{hint}</p>
      </header>
      {children}
    </section>
  );
}

const BUILT_AT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * "Version 1a2b3c4, built 4 Nov 2026, 21:35": the start of the commit it's
 * built from (linked to it on GitHub) and when it was built, in local time.
 */
function AppVersion() {
  const {APP_COMMIT: commit, APP_BUILT_AT: builtAt} = import.meta.env;
  const source = import.meta.env.APP_SOURCE_URL;
  const short = commit.slice(0, VERSION_COMMIT_CHARS) || 'unknown';
  return (
    <p className="mt-3 text-[12px] text-dim">
      Version{' '}
      {source && commit ? (
        <a
          href={`${source}/commit/${commit}`}
          target="_blank"
          rel="noreferrer"
          title={commit}
          className="font-mono text-accent hover:underline"
        >
          {short}
        </a>
      ) : (
        <span title={commit} className="font-mono text-fg">
          {short}
        </span>
      )}
      , built {BUILT_AT.format(new Date(builtAt))}
      {import.meta.env.DEV && ' (development server)'}
    </p>
  );
}

const PHONE_NAV_OPTIONS: {value: PhoneNav; label: string}[] = [
  {value: 'tabs', label: 'Tabs at the bottom'},
  {value: 'menu', label: 'A menu (☰)'},
];

/** How a phone moves between pages; this device only, like the theme. */
function PhoneNavSetting() {
  const nav = usePhoneNav(s => s.nav);
  const setNav = usePhoneNav(s => s.setNav);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-dim">On a phone, the pages are in</span>
      <Select
        value={nav}
        onChange={setNav}
        options={PHONE_NAV_OPTIONS}
        className="w-44"
        ariaLabel="On a phone, the pages are in"
      />
      <span className="text-dim">(this device only)</span>
    </div>
  );
}

function InstallApp() {
  const {canInstall, installed} = useInstall();
  if (installed)
    return <p className="text-[12px] text-dim">Running as an installed app.</p>;
  if (canInstall)
    return (
      <button className="btn" onClick={() => void install()}>
        Install app
      </button>
    );
  return (
    <p className="text-[12px] text-dim">
      Use your browser’s menu: “Install app” (Chrome, Edge) or Share → “Add to
      Home Screen” (Safari on iPhone and iPad).
    </p>
  );
}
