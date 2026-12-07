import { Coins } from 'iconoir-react-native';

import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { Obsidian } from '@/constants/theme';

export default function PortfolioScreen() {
  return (
    <ObsidianScreen>
      <EmptyStateCard
        description="Portfolio details will appear when paper trading is available."
        icon={
          <Coins
            color={Obsidian.colors.accent}
            height={Obsidian.spacing.icon}
            width={Obsidian.spacing.icon}
          />
        }
        title="No portfolio data yet."
      />
    </ObsidianScreen>
  );
}
