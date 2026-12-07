import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { Obsidian } from '@/constants/theme';

export function ObsidianScreen({ children }: PropsWithChildren) {
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.screen}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Obsidian.colors.background,
  },
  content: {
    flexGrow: 1,
    gap: Obsidian.spacing.section,
    paddingHorizontal: Obsidian.spacing.screen,
    paddingTop: Obsidian.spacing.large,
    paddingBottom: Obsidian.spacing.large,
  },
});
