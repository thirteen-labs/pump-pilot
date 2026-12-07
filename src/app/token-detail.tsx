import { Search } from 'iconoir-react-native';
import { useLocalSearchParams } from 'expo-router';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { useAppearance } from '@/features/settings/appearance-provider';

export default function TokenDetailScreen() {
  const { mintAddress } = useLocalSearchParams<{ mintAddress?: string }>();
  const { palette } = useAppearance();
  const hasMintAddress = typeof mintAddress === 'string' && mintAddress.trim().length > 0;

  return (
    <ObsidianScreen>
      <EmptyStateCard
        description={
          hasMintAddress
            ? 'Market data is not connected yet.'
            : 'Open this page after selecting a token in Discover.'
        }
        icon={
          <Search
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        }
        title="Token details are unavailable."
      />
      <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
    </ObsidianScreen>
  );
}
