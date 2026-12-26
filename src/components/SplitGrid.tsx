import type {ReactNode} from 'react';
import {Grid, GridSpan} from '@astryxdesign/core/Grid';
import {useMediaQuery} from '@astryxdesign/core/hooks';

/** Two-thirds / one-third row that stacks on narrow screens. */
export function SplitGrid({main, side}: {main: ReactNode; side: ReactNode}) {
  const isNarrow = useMediaQuery('(max-width: 1100px)');
  if (isNarrow) {
    return (
      <Grid columns={1} gap={4}>
        {main}
        {side}
      </Grid>
    );
  }
  return (
    <Grid columns={3} gap={4}>
      <GridSpan columns={2}>{main}</GridSpan>
      <GridSpan columns={1}>{side}</GridSpan>
    </Grid>
  );
}
