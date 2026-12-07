import { Search } from 'iconoir-react-native';

import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { useAppearance } from '@/features/settings/appearance-provider';

export default function DiscoverScreen() {
  const { palette } = useAppearance();
  return (
    <ObsidianScreen>
      <EmptyStateCard
        description="Token discovery will be available when market data is connected."
        icon={
          <Search
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        }
        title="No market data yet."
      />
    </ObsidianScreen>
  );
}
