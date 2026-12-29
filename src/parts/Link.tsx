import type { ReactNode } from 'react';
import { visit } from '../group.ts';

interface LinkProps {
  /** Without a group, it goes to the start. */
  group?: string;
  id?: string;
  className?: string;
  label?: string;
  children: ReactNode;
}

/** Goes to a group or the start without loading the page again. Opening it in a new tab still works. */
export function Link({ group, id, className, label, children }: LinkProps) {
  return (
    <a
      id={id}
      className={className}
      aria-label={label}
      href={group ? `/?group=${encodeURIComponent(group)}` : '/'}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        visit(group);
      }}
    >
      {children}
    </a>
  );
}
