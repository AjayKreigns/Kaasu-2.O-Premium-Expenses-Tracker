import type {ReactNode} from 'react';
import {Layout, LayoutContent, LayoutHeader, HStack, VStack, StackItem} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {RevealStack} from './Motion';

interface PageFrameProps {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** Shared page chrome: title row (with the mobile nav toggle) above scrolling content. */
export function PageFrame({title, subtitle, actions, children}: PageFrameProps) {
  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
            <HStack gap={3} vAlign="center">
              <VStack gap={0.5}>
                <Heading level={1} accessibilityLevel={1}>
                  {title}
                </Heading>
                <Text type="supporting" color="secondary">
                  {subtitle}
                </Text>
              </VStack>
            </HStack>
            {actions ? <StackItem>{actions}</StackItem> : null}
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent role="main" padding={5}>
          <VStack gap={5}>
            <RevealStack>{children}</RevealStack>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
