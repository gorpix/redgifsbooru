import { SHORTCUT_HELP } from './shortcuts';

/** The keyboard shortcut list; clicking the backdrop closes it (Escape is handled by the shortcuts). */
export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div class="rgb-help-backdrop" onClick={onClose}>
      <div class="rgb-help" role="dialog" aria-label="Keyboard shortcuts" onClick={(event) => event.stopPropagation()}>
        <h2>Keyboard shortcuts</h2>
        <dl>
          {SHORTCUT_HELP.map((row) => (
            <div key={row.keys}>
              <dt>{row.keys}</dt>
              <dd>{row.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
