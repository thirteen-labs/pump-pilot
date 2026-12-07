import { StyleSheet, View } from 'react-native';

import { Obsidian } from '@/constants/theme';
import { ObsidianText } from '@/components/obsidian-text';

type ObsidianStatusLabelProps = {
  label: string;
  tone?: 'primary' | 'secondary';
};

export function ObsidianStatusLabel({
  label,
  tone = 'primary',
}: ObsidianStatusLabelProps) {
  return (
    <View style={styles.container}>
      <ObsidianText variant={tone === 'primary' ? 'label' : 'supporting'}>
        {label}
      </ObsidianText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    backgroundColor: Obsidian.colors.raised,
    borderColor: Obsidian.colors.border,
    borderCurve: 'continuous',
    borderRadius: Obsidian.radius.status,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 32,
    paddingHorizontal: Obsidian.spacing.card,
    paddingVertical: Obsidian.spacing.small,
  },
});
