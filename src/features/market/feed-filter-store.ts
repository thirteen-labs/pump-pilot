import { create } from 'zustand';

export type SortOption = 'newest' | 'oldest';
export type TimeFilter = 'all' | 'hour' | 'day';

interface FeedFilterState {
  searchTerm: string;
  timeFilter: TimeFilter;
  sort: SortOption;
  feedGeneration: number;
  setSearchTerm: (term: string) => void;
  setTimeFilter: (filter: TimeFilter) => void;
  setSort: (sort: SortOption) => void;
  bumpGeneration: () => void;
}

export const useFeedFilterStore = create<FeedFilterState>((set) => ({
  searchTerm: '',
  timeFilter: 'all',
  sort: 'newest',
  feedGeneration: 0,
  setSearchTerm: (searchTerm) => set({ searchTerm }),
  setTimeFilter: (timeFilter) => set({ timeFilter }),
  setSort: (sort) => set({ sort }),
  bumpGeneration: () => set((state) => ({ feedGeneration: state.feedGeneration + 1 })),
}));
