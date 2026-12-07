import { FlashList, type FlashListProps } from '@shopify/flash-list';
import { StyleSheet } from 'react-native';

type ObsidianListProps<ItemT> = Omit<FlashListProps<ItemT>, 'keyExtractor'> & {
  keyExtractor: NonNullable<FlashListProps<ItemT>['keyExtractor']>;
};

export function ObsidianList<ItemT>({
  style,
  ...props
}: ObsidianListProps<ItemT>) {
  return <FlashList {...props} style={[styles.list, style]} />;
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
});
