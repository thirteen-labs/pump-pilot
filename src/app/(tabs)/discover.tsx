import { Search } from 'iconoir-react-native';

import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { Obsidian } from '@/constants/theme';

export default function DiscoverScreen() {
  return (
    <ObsidianScreen>
      <EmptyStateCard
        description="Token discovery will be available when market data is connected."
        icon={
          <Search
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        }
        title="No market data yet."
      />
    </ObsidianScreen>
  );
}
