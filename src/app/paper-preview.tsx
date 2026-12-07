import { CandlestickChart } from 'iconoir-react-native';
import { useLocalSearchParams } from 'expo-router';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { Obsidian } from '@/constants/theme';

export default function PaperPreviewScreen() {
  const { mintAddress } = useLocalSearchParams<{ mintAddress?: string }>();
  const hasMintAddress = typeof mintAddress === 'string' && mintAddress.trim().length > 0;

  return (
    <ObsidianScreen>
      <EmptyStateCard
        description={
          hasMintAddress
            ? 'No order has been placed.'
            : 'Select a token in Discover to preview it. No order has been placed.'
        }
        icon={
          <CandlestickChart
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        }
        title="A preview needs real token data."
      />
      <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
    </ObsidianScreen>
  );
}
