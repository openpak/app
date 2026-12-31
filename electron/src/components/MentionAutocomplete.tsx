import { useInterfaceText } from '../i18n/interfaceText';
import { Gamepad2, Hash, Lock, Megaphone } from 'lucide-react';
import { GameArt, UserAvatar } from './BrandIcons';
import type { MentionCandidate } from '../utils/mentions';

export function MentionAutocomplete({
  items,
  selectedIndex,
  onSelect,
}: {
  items: MentionCandidate[];
  selectedIndex: number;
  onSelect: (candidate: MentionCandidate) => void;
}) {
  const ui = useInterfaceText();
  if (items.length === 0) return null;
  const activeIdx = ((selectedIndex % items.length) + items.length) % items.length;

  return (
    <div className="msg-autocomplete" role="listbox" aria-label={ui("ui.Mention suggestions")}>
      {items.map((item, idx) => (
        <button
          key={`${item.kind}-${item.tag}`}
          type="button"
          role="option"
          aria-selected={idx === activeIdx}
          className={`msg-autocomplete-item ${idx === activeIdx ? 'is-selected' : ''}`}
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(item);
          }}
        >
          <span className="msg-autocomplete-leading" aria-hidden="true">
            {item.kind === 'user' ? (
              <UserAvatar label={item.tag} url={item.avatarUrl} size={18} status={item.status} />
            ) : item.kind === 'game' ? (
              <GameArt src={item.artUrl} size={18} radius={4} />
            ) : item.kind === 'platform' ? (
              <Gamepad2 size={14} style={{ color: 'var(--teal)' }} />
            ) : item.kind === 'everyone' ? (
              <Megaphone size={14} style={{ color: 'var(--warn)' }} />
            ) : item.privateChannel ? (
              <Lock size={13} />
            ) : (
              <Hash size={14} />
            )}
          </span>
          <span className="msg-autocomplete-label">{item.label}</span>
          {item.sub && <span className="msg-autocomplete-sub truncate">{item.sub}</span>}
          {item.badge && <span className="msg-autocomplete-badge">{item.badge}</span>}
        </button>
      ))}
    </div>
  );
}
