import { UserCircle } from 'iconoir-react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { useAppearance } from '@/features/settings/appearance-provider';

export default function UserProfileScreen() {
  const { palette } = useAppearance();

  return (
    <ObsidianScreen>
      <EmptyStateCard
        description="Account details will appear here after sign in. No profile data is stored on this device yet."
        icon={
          <UserCircle
            color={palette.colors.accent}
            height={palette.spacing.icon}
            width={palette.spacing.icon}
          />
        }
        title="Profile data is not connected."
      />
      <ObsidianActionLink href="/(tabs)/settings" label="Back to Settings" />
    </ObsidianScreen>
  );
}
