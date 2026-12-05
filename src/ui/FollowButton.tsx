// "Follow" / "Unfollow" a creator (the follows store). Shows a short note when the request fails.
import { useAccount, useAccountToggle, useEnsureLoaded } from './account';
import { LOGIN_URL } from './accountHelpers';

export function FollowButton({ name, link = false, compact = false }: {
  name: string;
  /** Render as a text link (post page) instead of a button. */
  link?: boolean;
  /** Render as a small heart button (♡ / ♥). */
  compact?: boolean;
}) {
  const account = useAccount();
  useEnsureLoaded(account?.follows ?? null);
  const follow = useAccountToggle(account?.follows ?? null, name, 'follow');
  if (!account) return null;
  const label = follow.on ? 'Unfollow' : 'Follow';
  return (
    <span class="rgb-follow">
      <button
        type="button"
        class={compact ? `rgb-mini${follow.on ? ' on' : ''}` : link ? 'link-btn' : undefined}
        aria-pressed={compact ? follow.on : undefined}
        title={`${label} ${name} on RedGifs`}
        onClick={() => { void follow.toggle(); }}
      >
        {compact ? (follow.on ? '♥' : '♡') : label}
      </button>
      {follow.note && (
        <span class={`rgb-inline-note ${follow.note.kind}`} role="status">
          {' '}
          {follow.note.kind === 'login'
            ? <a href={LOGIN_URL} target="_blank" rel="noopener noreferrer">{follow.note.text}</a>
            : follow.note.text}
        </span>
      )}
    </span>
  );
}
