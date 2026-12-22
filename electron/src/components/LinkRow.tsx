import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export function LinkRow({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  detail: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="cp-link" onClick={onClick}>
      {icon}
      <span className="cp-link-copy">
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}
