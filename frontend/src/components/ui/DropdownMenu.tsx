import React, { useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { IconButton } from './Button';
import { Popover } from './Popover';

export interface DropdownItem {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function DropdownMenu({
  items,
  label = 'More actions',
  trigger,
}: {
  items: DropdownItem[];
  label?: string;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  const visibleItems = items.filter((item) => !item.disabled);

  return (
    <div className="mh-menu-wrap" ref={anchorRef} onClick={(e) => e.stopPropagation()}>
      {trigger ? (
        <div onClick={() => setOpen((o) => !o)} style={{ display: 'inline-flex' }}>
          {trigger}
        </div>
      ) : (
        <IconButton
          label={label}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          style={{ minWidth: 44, minHeight: 44 }}
        >
          <MoreHorizontal size={18} strokeWidth={1.75} />
        </IconButton>
      )}

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        mobileTitle={label}
        align="right"
        minWidth={210}
        maxWidth={280}
        maxHeight={320}
      >
        <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {visibleItems.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`mh-menu-item ${item.danger ? 'danger' : ''}`}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </Popover>
    </div>
  );
}
