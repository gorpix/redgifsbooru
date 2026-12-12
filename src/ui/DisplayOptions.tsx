import { useMemo } from 'preact/hooks';
import { getSettings, MAX_COLUMNS, PAGE_ROWS, pageSizeFor, subscribeSettings, THUMB_SIZES, updateSettings, type MaxColumns, type PageRows, type ThumbSize } from '../store/settings';
import { useSubscription } from './hooks';

/** The three layout selects (thumbnail size, max columns, posts per page), shared by the Settings page and the sidebar.
 * `compact` drops the help text. Changes go through updateSettings and apply live. */
export function DisplayOptions({ compact = false }: { compact?: boolean }) {
  const version = useSubscription(subscribeSettings);
  const settings = useMemo(() => getSettings(), [version]);
  const cols = settings.maxColumns === 'full' ? 10 : settings.maxColumns;
  const help = (text: string) => (compact ? null : <><br /><span class="muted">{text}</span></>);
  return (
    <>
      <p>
        <label class="rgb-filter-check">
          <input type="checkbox" checked={settings.playerOn} onChange={(e) => updateSettings({ playerOn: (e.currentTarget as HTMLInputElement).checked })} />
          <span>Player</span>
        </label>
      </p>
      <p class="rgb-orientation">
        <label>
          Thumbnail size:{' '}
          <select
            class="rgb-orientation-select"
            value={settings.thumbSize}
            onChange={(event) => updateSettings({ thumbSize: (event.currentTarget as HTMLSelectElement).value as ThumbSize })}
          >
            {THUMB_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      </p>
      <p class="rgb-orientation">
        <label>
          Max columns:{' '}
          <select
            class="rgb-orientation-select"
            value={String(settings.maxColumns)}
            onChange={(event) => {
              const v = (event.currentTarget as HTMLSelectElement).value;
              updateSettings({ maxColumns: v === 'full' ? 'full' : (Number(v) as MaxColumns) });
            }}
          >
            {MAX_COLUMNS.map((c) => <option key={c} value={String(c)}>{c === 'full' ? 'Full' : c}</option>)}
          </select>
        </label>
        {help('Thumbnails per row at most; Full uses the whole width.')}
      </p>
      <p class="rgb-orientation">
        <label>
          Posts per page:{' '}
          <select
            class="rgb-orientation-select"
            value={settings.pageRows}
            onChange={(event) => updateSettings({ pageRows: (event.currentTarget as HTMLSelectElement).value as PageRows })}
          >
            {PAGE_ROWS.map((rows) => {
              const size = pageSizeFor({ maxColumns: settings.maxColumns, pageRows: rows });
              return <option key={rows} value={rows}>{`${size} (${cols} × ${size / cols})`}</option>;
            })}
          </select>
        </label>
        {help(`Columns × rows.${settings.maxColumns === 'full' ? ' With Full width, pages are sized for 10 columns.' : ''}`)}
      </p>
    </>
  );
}

/** Sidebar panel with the display options, right under the filters. */
export function DisplayPanel() {
  return (
    <section class="rgb-display-panel">
      <h2>Display</h2>
      <DisplayOptions compact />
    </section>
  );
}
