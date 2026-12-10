import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import type { Ref } from 'react';
import { StyleSheet } from 'react-native';

type ObsidianListProps<ItemT> = Omit<FlashListProps<ItemT>, 'keyExtractor' | 'ref'> & {
  keyExtractor: NonNullable<FlashListProps<ItemT>['keyExtractor']>;
  ref?: Ref<FlashListRef<ItemT>>;
};

export function ObsidianList<ItemT>({ style, ref, ...props }: ObsidianListProps<ItemT>) {
  return <FlashList ref={ref} {...props} style={[styles.list, style]} />;
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
});
