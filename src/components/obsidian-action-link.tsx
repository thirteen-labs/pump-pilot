import { ArrowRight } from 'iconoir-react-native';
import { Link, type Href } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ObsidianText } from '@/components/obsidian-text';
import { Obsidian } from '@/constants/theme';

type ObsidianActionLinkProps = {
  href: Href;
  label: string;
};

export function ObsidianActionLink({ href, label }: ObsidianActionLinkProps) {
  return (
    <Link asChild href={href}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        style={styles.button}
      >
        <ObsidianText style={styles.label} variant="label">
          {label}
        </ObsidianText>
        <ArrowRight
          accessible={false}
          color={Obsidian.colors.background}
          height={Obsidian.spacing.icon}
          width={Obsidian.spacing.icon}
        />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: Obsidian.colors.lime,
    borderCurve: 'continuous',
    borderRadius: Obsidian.radius.status,
    flexDirection: 'row',
    gap: Obsidian.spacing.small,
    justifyContent: 'center',
    minHeight: Obsidian.spacing.touchTarget,
    paddingHorizontal: Obsidian.spacing.card,
  },
  label: {
    color: Obsidian.colors.background,
  },
});
