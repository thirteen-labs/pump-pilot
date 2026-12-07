import { StyleSheet, View } from 'react-native';

import { Obsidian } from '@/constants/theme';
import { ObsidianText } from '@/components/obsidian-text';

type ObsidianScreenHeadingProps = {
  title: string;
  description?: string;
};

export function ObsidianScreenHeading({
  title,
  description,
}: ObsidianScreenHeadingProps) {
  return (
    <View style={styles.container}>
      <ObsidianText accessibilityRole="header" variant="heading">
        {title}
      </ObsidianText>
      {description ? (
        <ObsidianText variant="supporting">{description}</ObsidianText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Obsidian.spacing.small,
  },
});
