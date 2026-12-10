import { HomeSimple } from 'iconoir-react-native';
import { StyleSheet, Text, View } from 'react-native';

import {
  HomeAccountSection,
  HomeActivitySection,
  HomeBotSection,
  HomePositionsSection,
} from '@/components/home-dashboard';
import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianScreenHeading } from '@/components/obsidian-screen-heading';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { MaxContentWidth, type AppPalette } from '@/constants/theme';
import { HOME_DASHBOARD_UNAVAILABLE } from '@/features/home/dashboard';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export default function HomeScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const dashboard = HOME_DASHBOARD_UNAVAILABLE;
  const mode = dashboard.account.status === 'available' ? dashboard.account.data.mode : null;

  return (
    <ObsidianScreen>
      <View style={styles.content}>
        <View style={styles.brand}>
          <View style={styles.brandIdentity}>
            <View aria-hidden style={styles.brandMark}>
              <HomeSimple
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            </View>
            <Text style={styles.brandName}>PUMP PILOT AI</Text>
          </View>
          {mode ? (
            <ObsidianStatusLabel label={mode === 'paper' ? 'Paper mode' : 'Live mode'} />
          ) : null}
        </View>

        <ObsidianScreenHeading
          description="Validated account, automation, position, and activity data will appear here."
          title="Your trading cockpit."
        />

        <HomeAccountSection section={dashboard.account} />
        <HomeBotSection section={dashboard.bot} />
        <HomePositionsSection section={dashboard.positions} />
        <HomeActivitySection section={dashboard.activity} />

        <ObsidianActionLink href="/(tabs)/discover" label="Explore Discover" />
      </View>
    </ObsidianScreen>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    content: {
      alignSelf: 'center',
      gap: palette.spacing.section,
      maxWidth: MaxContentWidth,
      width: '100%',
    },
    brand: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    brandIdentity: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    brandMark: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderCurve: 'continuous',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      height: palette.spacing.touchTarget,
      justifyContent: 'center',
      width: palette.spacing.touchTarget,
    },
    brandName: {
      color: palette.colors.accent,
      fontFamily: palette.fonts.bold,
      fontSize: palette.type.label,
      letterSpacing: 1.2,
    },
  });
}
