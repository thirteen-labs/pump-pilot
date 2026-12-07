import { Coins } from 'iconoir-react-native';

import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { useAppearance } from '@/features/settings/appearance-provider';

export default function PortfolioScreen() {
  const { palette } = useAppearance();
  return (
    <ObsidianScreen>
      <EmptyStateCard
        description="Portfolio details will appear when paper trading is available."
        icon={
          <Coins
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        }
        title="No portfolio data yet."
      />
    </ObsidianScreen>
  );
}
