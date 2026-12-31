import {useState, type ComponentProps} from 'react';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Icon} from '@astryxdesign/core/Icon';
import {EllipsisHorizontalIcon} from '@heroicons/react/24/outline';

type Props = Pick<ComponentProps<typeof MoreMenu>, 'items' | 'label' | 'size'>;

/**
 * A "more actions" menu for a row. Every real menu builds its whole popup (all items) up front, and a
 * page with a dozen rows paid for a dozen popups on each visit. This shows a plain button first and
 * swaps in the real menu, already open, on the first click, so the cost is paid only when it is used.
 */
export function RowMenu({items, label = 'More options', size = 'sm'}: Props) {
  const [armed, setArmed] = useState(false);
  const [open, setOpen] = useState(false);
  const icon = <Icon icon={EllipsisHorizontalIcon} />;
  if (!armed) {
    return (
      <IconButton
        label={label}
        tooltip={label}
        variant="ghost"
        size={size === 'md' ? 'md' : 'sm'}
        icon={icon}
        onClick={() => {
          setArmed(true);
          setOpen(true);
        }}
      />
    );
  }
  return <MoreMenu label={label} size={size} icon={icon} items={items} isMenuOpen={open} onOpenChange={setOpen} />;
}
