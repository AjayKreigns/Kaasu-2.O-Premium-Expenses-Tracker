import type {ReactNode} from 'react';
import {DialogHeader} from '@astryxdesign/core/Dialog';
import {HStack, Layout, LayoutContent, LayoutFooter} from '@astryxdesign/core/Layout';

interface DialogFrameProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Buttons, right-aligned */
  footer: ReactNode;
  children: ReactNode;
}

/** Header / scrolling body / action footer, the structure Astryx's form dialog uses. */
export function DialogFrame({title, subtitle, onClose, footer, children}: DialogFrameProps) {
  return (
    <Layout
      header={<DialogHeader title={title} subtitle={subtitle} onOpenChange={() => onClose()} />}
      content={<LayoutContent>{children}</LayoutContent>}
      footer={
        <LayoutFooter>
          <HStack gap={2} hAlign="end">
            {footer}
          </HStack>
        </LayoutFooter>
      }
    />
  );
}
