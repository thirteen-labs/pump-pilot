import { router, type Href } from 'expo-router';
import { Clock, Coins, Lock } from 'iconoir-react-native';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import {
  DEFAULT_PORTFOLIO_MODE,
  PORTFOLIO_MODE_COPY,
  PORTFOLIO_MODE_LABELS,
  PORTFOLIO_MODES,
  type PortfolioMode,
} from '@/features/portfolio/mode';
import type {
  LiveActivityItem,
  LivePosition,
  LiveSyncState,
  PaperAccount,
  PaperCashMovement,
  PaperOrderResult,
} from '@/features/portfolio/contracts';
import { formatAtomicAmount, type PaperPosition } from '@/features/portfolio/paper-ledger';
import {
  isAmbiguousPaperError,
  liveApiErrorMessage,
  PaperCashKeyStore,
  paperApiErrorMessage,
  shortMintLabel,
} from '@/features/portfolio/server-client';
import { useLivePortfolio } from '@/features/portfolio/use-live-portfolio';
import { trackedApiErrorMessage } from '@/features/tracked-wallet/server-client';
import { useTrackedWallets } from '@/features/tracked-wallet/use-tracked-wallets';
import { usePaperAccount } from '@/features/portfolio/use-paper-account';
import { useServerPaperAccount } from '@/features/portfolio/use-server-paper';
import type { ApiError } from '@/services/data-api';
import {
  formatLamportsToSol,
  formatSolAmount,
  parseSolanaPublicKey,
  parseSolToLamports,
  shortAddressLabel,
  type PaperWallet,
  type WalletDirection,
  type WalletTransaction,
} from '@/features/portfolio/wallet';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

export default function PortfolioScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [mode, setMode] = useState<PortfolioMode>(DEFAULT_PORTFOLIO_MODE);
  const copy = PORTFOLIO_MODE_COPY[mode];
  const paperCopy = PORTFOLIO_MODE_COPY.paper;
  const paperWallet = usePaperAccount();
  // Signed-in paper mode runs on the server paper account (spec 0018);
  // signed-out use keeps the on-device wallet below unchanged.
  const serverPaper = useServerPaperAccount({ fetchOrders: true, fetchCash: true });
  const live = useLivePortfolio();
  const moveServerCash = serverPaper.moveCash;
  const cashKeyStoreRef = useRef(new PaperCashKeyStore());
  const [serverCashSaving, setServerCashSaving] = useState(false);

  const handleServerTransact = useCallback(
    async (direction: WalletDirection, amountSol: string): Promise<string | null> => {
      const parsed = parseSolToLamports(amountSol);
      if (!parsed.ok) return parsed.error;
      const amountLamports = parsed.lamports.toString();
      // One key per exact (direction, amount) intent: retrying after an
      // ambiguous network failure returns the original server result
      // instead of moving cash twice (spec 0018 AC3/AC4).
      const idempotencyKey = cashKeyStoreRef.current.keyFor(direction, amountLamports);
      setServerCashSaving(true);
      try {
        await moveServerCash({ idempotencyKey, direction, amountLamports });
        cashKeyStoreRef.current.clear(direction, amountLamports);
        return null;
      } catch (error) {
        // Ambiguous outcome: the reply never arrived, so the move may
        // have landed. The pinned key makes a same-amount retry safe;
        // say so instead of a generic failure that invites edits.
        if (isAmbiguousPaperError(error)) {
          return 'We could not confirm whether this cash move completed. Retry the same amount — the same reference prevents moving cash twice.';
        }
        return paperApiErrorMessage(error);
      } finally {
        setServerCashSaving(false);
      }
    },
    [moveServerCash],
  );

  return (
    <ObsidianScreen tabBarInset>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label={copy.statusLabel} />
          <ObsidianStatusLabel
            label={
              mode === 'live' && live.signedIn
                ? liveSyncStatusLabel(live.syncState)
                : mode === 'paper' && serverPaper.signedIn
                  ? 'Server paper account'
                  : copy.connectionLabel
            }
            tone="secondary"
          />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          Portfolio
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          {mode === 'live'
            ? 'Live tracks one public wallet address read-only. The app never holds your keys and never signs or submits transactions.'
            : serverPaper.signedIn
              ? 'Paper funds are recorded on your server paper account and never move real SOL.'
              : 'Paper funds stay on this device and never move real SOL. Sign in to use the server paper account or read-only Live wallet tracking.'}
        </ObsidianText>
      </ObsidianSurface>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Mode
        </ObsidianText>
        <ObsidianSurface>
          <View style={styles.modeRow}>
            {PORTFOLIO_MODES.map((option) => (
              <ModeOption
                key={option}
                mode={option}
                onSelect={setMode}
                selected={mode === option}
              />
            ))}
          </View>
        </ObsidianSurface>
      </View>

      {mode === 'paper' && !serverPaper.signedIn ? (
        <>
          <View style={styles.section}>
            <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
              Paper wallet
            </ObsidianText>
            <PaperWalletCard
              isSaving={paperWallet.isSaving}
              onTransact={paperWallet.transact}
              readError={paperWallet.readError ?? paperWallet.ledgerReadError}
              ready={paperWallet.ready}
              wallet={paperWallet.wallet}
            />
          </View>

          <View style={styles.section}>
            <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
              Positions
            </ObsidianText>
            {paperWallet.positions.some((p) => p.quantityAtomic !== '0') ? (
              <PaperPositionsList positions={paperWallet.positions} />
            ) : (
              <EmptyStateCard
                description={paperCopy.positionsDescription}
                icon={
                  <Coins
                    color={palette.colors.accent}
                    height={palette.spacing.icon}
                    width={palette.spacing.icon}
                  />
                }
                title={paperCopy.positionsTitle}
              />
            )}
          </View>

          <View style={styles.section}>
            <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
              Activity
            </ObsidianText>
            {paperWallet.wallet.transactions.length > 0 ? (
              <WalletActivityList transactions={paperWallet.wallet.transactions} />
            ) : (
              <EmptyStateCard
                description={paperCopy.activityDescription}
                icon={
                  <Clock
                    color={palette.colors.textMuted}
                    height={palette.spacing.icon}
                    width={palette.spacing.icon}
                  />
                }
                title={paperCopy.activityTitle}
              />
            )}
          </View>
        </>
      ) : mode === 'paper' ? (
        <ServerPaperSections
          account={serverPaper.account}
          accountError={serverPaper.accountError}
          cashMovements={serverPaper.cashMovements}
          cashError={serverPaper.cashError}
          hasMoreCash={serverPaper.hasMoreCash}
          hasMoreOrders={serverPaper.hasMoreOrders}
          isCashSaving={serverCashSaving}
          isLoadingMoreCash={serverPaper.isLoadingMoreCash}
          isLoadingMoreOrders={serverPaper.isLoadingMoreOrders}
          onLoadMoreCash={() => void serverPaper.loadMoreCash()}
          onLoadMoreOrders={() => void serverPaper.loadMoreOrders()}
          onRefreshAccount={() => void serverPaper.refreshAccount()}
          onRefreshCash={() => void serverPaper.refreshCash()}
          onRefreshOrders={() => void serverPaper.refreshOrders()}
          onTransact={handleServerTransact}
          orders={serverPaper.orders}
          ordersError={serverPaper.ordersError}
        />
      ) : (
        <LiveSections live={live} />
      )}
    </ObsidianScreen>
  );
}

function liveSyncStatusLabel(state: LiveSyncState | null): string {
  switch (state) {
    case 'queued':
      return 'Sync queued';
    case 'running':
      return 'Syncing wallet…';
    case 'ready':
      return 'Wallet synced';
    case 'incomplete':
      return 'Sync incomplete';
    case 'failed':
      return 'Sync failed';
    default:
      return 'Read-only wallet tracking';
  }
}

type LiveSectionsProps = {
  live: ReturnType<typeof useLivePortfolio>;
};

/**
 * Signed-in Live sections (spec 0006): set one read-only public wallet
 * address, queue/refresh its finalized-history sync, and read derived
 * positions + history. Unknown basis stays unknown — never zero-filled.
 * Signed-out use only explains the sign-in requirement.
 */
function LiveSections({ live }: LiveSectionsProps) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [addressInput, setAddressInput] = useState('');
  const [addressError, setAddressError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const syncing = live.syncState === 'queued' || live.syncState === 'running';
  const walletSet = live.walletAddress !== null;

  const saveWallet = useCallback(async () => {
    const parsed = parseSolanaPublicKey(addressInput);
    if (!parsed.ok) {
      setAddressError(parsed.error);
      return;
    }
    setAddressError(null);
    setSaving(true);
    try {
      await live.setWallet(parsed.address);
      setAddressInput('');
    } catch (error) {
      setAddressError(liveApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [addressInput, live]);

  const requestSync = useCallback(async () => {
    setSaving(true);
    setAddressError(null);
    try {
      await live.requestSync();
    } catch (error) {
      setAddressError(liveApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [live]);

  if (!live.signedIn) {
    return (
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Live wallet
        </ObsidianText>
        <EmptyStateCard
          description={PORTFOLIO_MODE_COPY.live.lockedDescription}
          icon={
            <Lock
              color={palette.colors.textMuted}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          }
          title={PORTFOLIO_MODE_COPY.live.lockedTitle}
        />
      </View>
    );
  }

  return (
    <>
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Live wallet
        </ObsidianText>
        <ObsidianSurface>
          {walletSet ? (
            <View style={styles.walletSummary}>
              <ObsidianText variant="label">Tracked wallet</ObsidianText>
              <ObsidianText selectable variant="bodySecondary">
                {shortAddressLabel(live.walletAddress!)}
              </ObsidianText>
              <ObsidianText accessibilityLiveRegion="polite" variant="muted">
                {liveSyncStatusLabel(live.syncState)}
                {live.lastSyncedAt ? ` · Last synced ${formatTimestamp(live.lastSyncedAt)}` : ''}
              </ObsidianText>
              {live.syncState === 'incomplete' ? (
                <ObsidianText variant="muted">
                  History is incomplete, so some quantities and cost basis may be unknown.
                  Request another sync to continue.
                </ObsidianText>
              ) : null}
              {live.syncState === 'failed' ? (
                <ObsidianText variant="muted">
                  The last sync failed. Request another sync when you are ready.
                </ObsidianText>
              ) : null}
            </View>
          ) : (
            <ObsidianText variant="bodySecondary">
              Paste a public Solana wallet address to track it read-only. No keys, no signing —
              ownership is never verified because a public address is public information.
            </ObsidianText>
          )}

          <View style={styles.form}>
            <ObsidianText variant="label">
              {walletSet ? 'Change tracked wallet' : 'Wallet address'}
            </ObsidianText>
            <TextInput
              accessibilityLabel="Solana wallet address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              onChangeText={(value) => {
                setAddressInput(value);
                setAddressError(null);
              }}
              onSubmitEditing={() => void saveWallet()}
              placeholder="Public address (read-only)"
              placeholderTextColor={palette.colors.textMuted}
              returnKeyType="done"
              style={styles.amountInput}
              value={addressInput}
            />
            {addressError ? (
              <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
                {addressError}
              </ObsidianText>
            ) : null}
            <View style={styles.formActions}>
              <Pressable
                accessibilityLabel={walletSet ? 'Update tracked wallet' : 'Track wallet'}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving || !addressInput.trim() }}
                disabled={saving || !addressInput.trim()}
                onPress={() => void saveWallet()}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                  (saving || !addressInput.trim()) && styles.controlDisabled,
                ]}
              >
                <ObsidianText style={styles.primaryButtonLabel} variant="label">
                  {saving ? 'Saving…' : walletSet ? 'Update wallet' : 'Track wallet'}
                </ObsidianText>
              </Pressable>
              {walletSet ? (
                <Pressable
                  accessibilityLabel="Sync tracked wallet now"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: saving || syncing }}
                  disabled={saving || syncing}
                  onPress={() => void requestSync()}
                  style={({ pressed }) => [
                    styles.ghostButton,
                    pressed && styles.walletActionPressed,
                    (saving || syncing) && styles.controlDisabled,
                  ]}
                >
                  <ObsidianText variant="label">{syncing ? 'Syncing…' : 'Sync now'}</ObsidianText>
                </Pressable>
              ) : null}
            </View>
            {walletSet ? (
              <ObsidianText variant="muted">
                Updating to a different address clears the tracked history for the old wallet.
                Syncs are limited to one request per minute.
              </ObsidianText>
            ) : null}
          </View>
        </ObsidianSurface>
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Live positions
        </ObsidianText>
        {live.positionsError && live.positions === null ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
              Your Live positions could not be loaded. {liveApiErrorMessage(live.positionsError)}
            </ObsidianText>
            <Pressable
              accessibilityLabel="Retry loading Live positions"
              accessibilityRole="button"
              onPress={live.refresh}
              style={({ pressed }) => [
                styles.ghostButton,
                styles.retryButton,
                pressed && styles.walletActionPressed,
              ]}
            >
              <ObsidianText variant="label">Retry</ObsidianText>
            </Pressable>
          </ObsidianSurface>
        ) : live.positions === null ? (
          <EmptyStateCard
            description="Loading your tracked wallet positions."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading positions"
          />
        ) : live.positions.length > 0 ? (
          <>
            {live.positionsError ? (
              <ObsidianSurface>
                <ObsidianText accessibilityLiveRegion="polite" variant="muted">
                  Showing your last loaded positions. The latest refresh failed, so values may
                  be out of date.
                </ObsidianText>
              </ObsidianSurface>
            ) : null}
            <LivePositionsList positions={live.positions} />
            {live.hasMorePositions ? (
              <View style={styles.retryButton}>
                <Pressable
                  accessibilityLabel="Load more Live positions"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: live.isLoadingMorePositions }}
                  disabled={live.isLoadingMorePositions}
                  onPress={() => void live.loadMorePositions()}
                  style={({ pressed }) => [
                    styles.ghostButton,
                    pressed && styles.walletActionPressed,
                    live.isLoadingMorePositions && styles.controlDisabled,
                  ]}
                >
                  <ObsidianText variant="label">
                    {live.isLoadingMorePositions ? 'Loading…' : 'Load more positions'}
                  </ObsidianText>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : (
          <EmptyStateCard
            description={
              walletSet
                ? syncing
                  ? 'Syncing finalized wallet history. Positions appear once the sync finishes.'
                  : 'No token positions were found in the synced history for this wallet yet.'
                : 'Track a public wallet address above to see its read-only positions here.'
            }
            icon={
              <Coins
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title={walletSet ? 'No Live positions yet' : 'No wallet tracked yet'}
          />
        )}
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Live activity
        </ObsidianText>
        {live.historyError && live.activity === null ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
              Your Live activity could not be loaded. {liveApiErrorMessage(live.historyError)}
            </ObsidianText>
            <Pressable
              accessibilityLabel="Retry loading Live activity"
              accessibilityRole="button"
              onPress={live.refresh}
              style={({ pressed }) => [
                styles.ghostButton,
                styles.retryButton,
                pressed && styles.walletActionPressed,
              ]}
            >
              <ObsidianText variant="label">Retry</ObsidianText>
            </Pressable>
          </ObsidianSurface>
        ) : live.activity === null ? (
          <EmptyStateCard
            description="Loading your tracked wallet activity."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading activity"
          />
        ) : live.activity.length > 0 ? (
          <>
            {live.historyError ? (
              <ObsidianSurface>
                <ObsidianText accessibilityLiveRegion="polite" variant="muted">
                  Showing your last loaded activity. The latest refresh failed, so this list may
                  be out of date.
                </ObsidianText>
              </ObsidianSurface>
            ) : null}
            <LiveActivityList activity={live.activity} />
            {live.hasMoreHistory ? (
              <View style={styles.retryButton}>
                <Pressable
                  accessibilityLabel="Load more Live activity"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: live.isLoadingMoreHistory }}
                  disabled={live.isLoadingMoreHistory}
                  onPress={() => void live.loadMoreHistory()}
                  style={({ pressed }) => [
                    styles.ghostButton,
                    pressed && styles.walletActionPressed,
                    live.isLoadingMoreHistory && styles.controlDisabled,
                  ]}
                >
                  <ObsidianText variant="label">
                    {live.isLoadingMoreHistory ? 'Loading…' : 'Load more activity'}
                  </ObsidianText>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : (
          <EmptyStateCard
            description={
              walletSet
                ? syncing
                  ? 'Syncing finalized wallet history. Activity appears once the sync finishes.'
                  : 'Buys, sells, transfers, and network fees from the synced history will appear here.'
                : 'Track a public wallet address above to see its read-only activity here.'
            }
            icon={
              <Clock
                color={palette.colors.textMuted}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title="No Live activity yet"
          />
        )}
      </View>

      <WatchedWalletsSection />
    </>
  );
}

/**
 * Watched wallets (spec 0020): add public addresses to a watch list,
 * see honest behaviour metrics and the eligibility badge, and open
 * one wallet for its saved trades. Signed in only (the parent Live
 * sections already gate signed-out use).
 */
function WatchedWalletsSection() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const watched = useTrackedWallets();
  const [addressInput, setAddressInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const addWallet = useCallback(async () => {
    const parsed = parseSolanaPublicKey(addressInput);
    if (!parsed.ok) {
      setFormError(parsed.error);
      return;
    }
    const label = labelInput.trim();
    if (label.length > 64) {
      setFormError('Labels can be at most 64 characters.');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await watched.addWallet({ walletAddress: parsed.address, label: label.length > 0 ? label : undefined });
      setAddressInput('');
      setLabelInput('');
    } catch (error) {
      setFormError(trackedApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [addressInput, labelInput, watched]);

  return (
    <View style={styles.section}>
      <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
        Watched wallets
      </ObsidianText>
      <ObsidianSurface>
        <ObsidianText variant="bodySecondary">
          Paste a public address to study a wallet. Metrics rebuild from its saved trades after
          each completed sync, and eligibility needs real history. You can watch at most 25
          wallets.
        </ObsidianText>
        <View style={styles.form}>
          <ObsidianText variant="label">Wallet address</ObsidianText>
          <TextInput
            accessibilityLabel="Watched wallet address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!saving}
            onChangeText={(value) => {
              setAddressInput(value);
              setFormError(null);
            }}
            onSubmitEditing={() => void addWallet()}
            placeholder="Public address (read-only)"
            placeholderTextColor={palette.colors.textMuted}
            returnKeyType="done"
            style={styles.amountInput}
            value={addressInput}
          />
          <ObsidianText variant="label">Label (optional)</ObsidianText>
          <TextInput
            accessibilityLabel="Watched wallet label"
            autoCapitalize="sentences"
            autoCorrect={false}
            editable={!saving}
            maxLength={64}
            onChangeText={(value) => {
              setLabelInput(value);
              setFormError(null);
            }}
            onSubmitEditing={() => void addWallet()}
            placeholder="Nickname for this wallet"
            placeholderTextColor={palette.colors.textMuted}
            returnKeyType="done"
            style={styles.amountInput}
            value={labelInput}
          />
          {formError ? (
            <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
              {formError}
            </ObsidianText>
          ) : null}
          <View style={styles.formActions}>
            <Pressable
              accessibilityLabel="Add watched wallet"
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || !addressInput.trim() }}
              disabled={saving || !addressInput.trim()}
              onPress={() => void addWallet()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                (saving || !addressInput.trim()) && styles.controlDisabled,
              ]}
            >
              <ObsidianText style={styles.primaryButtonLabel} variant="label">
                {saving ? 'Adding…' : 'Add wallet'}
              </ObsidianText>
            </Pressable>
          </View>
        </View>
      </ObsidianSurface>

      {watched.error && watched.entries === null ? (
        <ObsidianSurface>
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            Watched wallets could not be loaded. {trackedApiErrorMessage(watched.error)}
          </ObsidianText>
          <Pressable
            accessibilityLabel="Retry loading watched wallets"
            accessibilityRole="button"
            onPress={watched.refresh}
            style={({ pressed }) => [
              styles.ghostButton,
              styles.retryButton,
              pressed && styles.walletActionPressed,
            ]}
          >
            <ObsidianText variant="label">Retry</ObsidianText>
          </Pressable>
        </ObsidianSurface>
      ) : watched.entries === null ? (
        <EmptyStateCard
          description="Loading your watched wallets."
          icon={<ActivityIndicator color={palette.colors.accent} />}
          title="Loading watched wallets"
        />
      ) : watched.entries.length > 0 ? (
        <>
          {watched.error ? (
            <ObsidianText accessibilityLiveRegion="polite" variant="muted">
              Showing your last loaded watched wallets. The latest refresh failed, so values may
              be out of date.
            </ObsidianText>
          ) : null}
          <ObsidianSurface>
            <View style={styles.activityList}>
              {watched.entries.map((entry) => (
                <Pressable
                  accessibilityHint="Opens metrics and saved trades for this wallet"
                  accessibilityLabel={`Open watched wallet ${entry.label ?? shortAddressLabel(entry.walletAddress)}`}
                  accessibilityRole="button"
                  key={entry.id}
                  onPress={() => router.push(`/tracked-wallet?id=${entry.id}` as Href)}
                  style={({ pressed }) => [styles.watchedRow, pressed && styles.walletActionPressed]}
                >
                  <View style={styles.activityDetails}>
                    <ObsidianText variant="label">
                      {entry.label ?? shortAddressLabel(entry.walletAddress)}
                    </ObsidianText>
                    <ObsidianText variant="muted">
                      {entry.metrics.eligible ? 'Eligible · ' : ''}
                      {entry.metrics.realizedKnownLamports !== null
                        ? `Realized ${formatSolAmount(entry.metrics.realizedKnownLamports)}`
                        : 'Realized profit unknown'}
                    </ObsidianText>
                    <ObsidianText variant="muted">
                      {liveSyncStatusLabel(entry.syncState)} · {entry.metrics.closedTradeCount}{' '}
                      closed trades
                    </ObsidianText>
                  </View>
                  <ObsidianText variant="label">View</ObsidianText>
                </Pressable>
              ))}
            </View>
          </ObsidianSurface>
          {watched.hasMore ? (
            <View style={styles.retryButton}>
              <Pressable
                accessibilityLabel="Load more watched wallets"
                accessibilityRole="button"
                accessibilityState={{ disabled: watched.isLoadingMore }}
                disabled={watched.isLoadingMore}
                onPress={() => void watched.loadMore()}
                style={({ pressed }) => [
                  styles.ghostButton,
                  pressed && styles.walletActionPressed,
                  watched.isLoadingMore && styles.controlDisabled,
                ]}
              >
                <ObsidianText variant="label">
                  {watched.isLoadingMore ? 'Loading…' : 'Load more wallets'}
                </ObsidianText>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : (
        <EmptyStateCard
          description="No watched wallets yet. Add a public address above and its history syncs in the background."
          icon={<Coins color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="No watched wallets yet"
        />
      )}
    </View>
  );
}

function liveCostBasisLabel(position: LivePosition): string {
  if (position.costBasisStatus === 'unknown' || position.knownCostBasisSol === null) {
    return 'Cost basis unknown';
  }
  const known = `${position.knownCostBasisSol} SOL`;
  return position.costBasisStatus === 'partial'
    ? `Known cost basis ${known} · remainder unknown`
    : `Cost basis ${known}`;
}

function LivePositionsList({ positions }: { positions: LivePosition[] }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {positions.map((position) => (
          <View key={position.normalizedMint} style={styles.activityRow}>
            <View style={styles.activityDetails}>
              <ObsidianText variant="label">
                {position.symbol ? `$${position.symbol}` : position.name}
              </ObsidianText>
              <ObsidianText variant="muted">{liveCostBasisLabel(position)}</ObsidianText>
              {position.marketValueSol !== null ? (
                <ObsidianText variant="muted">
                  Value {position.marketValueSol} SOL
                  {position.priceStatus !== 'fresh' ? ` (${position.priceStatus})` : ''}
                </ObsidianText>
              ) : (
                <ObsidianText variant="muted">Value unknown — no live price</ObsidianText>
              )}
              {position.realizedPnlSol !== null ? (
                <ObsidianText variant="muted">
                  Realized {position.realizedPnlSol} SOL
                  {position.realizedPnlStatus === 'partial' ? ' (partially known)' : ''}
                </ObsidianText>
              ) : position.realizedPnlStatus === 'unknown' ? (
                <ObsidianText variant="muted">Realized profit unknown</ObsidianText>
              ) : null}
            </View>
            <ObsidianText variant="label">
              {position.quantity}
              {position.symbol ? ` ${position.symbol}` : ''}
            </ObsidianText>
          </View>
        ))}
      </View>
    </ObsidianSurface>
  );
}

const LIVE_ACTIVITY_LABELS: Record<LiveActivityItem['activityType'], string> = {
  buy: 'Buy',
  sell: 'Sell',
  transfer_in: 'Received',
  transfer_out: 'Sent',
  network_fee: 'Network fee',
  unknown: 'Activity',
};

function LiveActivityList({ activity }: { activity: LiveActivityItem[] }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {activity.map((item) => {
          const isSol = item.normalizedMint === 'SOL';
          const quantity = isSol
            ? formatLamportsToSol(item.quantityDeltaAtomic)
            : formatAtomicAmount(item.quantityDeltaAtomic, item.tokenDecimals);
          return (
            <View key={item.id} style={styles.activityRow}>
              <View style={styles.activityDetails}>
                <ObsidianText variant="label">
                  {LIVE_ACTIVITY_LABELS[item.activityType]}
                  {isSol ? '' : ` · ${shortAddressLabel(item.normalizedMint)}`}
                </ObsidianText>
                <ObsidianText variant="muted">{formatTimestamp(item.timestamp)}</ObsidianText>
                {item.basisStatus === 'unknown' ? (
                  <ObsidianText variant="muted">Cost basis unknown</ObsidianText>
                ) : null}
              </View>
              <View style={styles.activityValues}>
                <ObsidianText variant="label">
                  {quantity}
                  {isSol ? ' SOL' : ''}
                </ObsidianText>
                {item.valueSolLamports !== null ? (
                  <ObsidianText variant="muted">
                    {formatSolAmount(item.valueSolLamports)}
                  </ObsidianText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </ObsidianSurface>
  );
}

type ServerPaperSectionsProps = {
  account: PaperAccount | null;
  accountError: ApiError | null;
  cashMovements: PaperCashMovement[] | null;
  cashError: ApiError | null;
  hasMoreCash: boolean;
  hasMoreOrders: boolean;
  isCashSaving: boolean;
  isLoadingMoreCash: boolean;
  isLoadingMoreOrders: boolean;
  onLoadMoreCash: () => void;
  onLoadMoreOrders: () => void;
  onRefreshAccount: () => void;
  onRefreshCash: () => void;
  onRefreshOrders: () => void;
  onTransact: (direction: WalletDirection, amountSol: string) => Promise<string | null>;
  orders: PaperOrderResult[] | null;
  ordersError: ApiError | null;
};

/**
 * Signed-in paper sections (spec 0018): server cash via the shared
 * wallet card, server positions, and server order history as activity.
 * Loading, error, and empty states stay explicit — nothing is derived
 * client-side from the on-device ledger.
 */
function ServerPaperSections({
  account,
  accountError,
  cashMovements,
  cashError,
  hasMoreCash,
  hasMoreOrders,
  isCashSaving,
  isLoadingMoreCash,
  isLoadingMoreOrders,
  onLoadMoreCash,
  onLoadMoreOrders,
  onRefreshAccount,
  onRefreshCash,
  onRefreshOrders,
  onTransact,
  orders,
  ordersError,
}: ServerPaperSectionsProps) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const paperCopy = PORTFOLIO_MODE_COPY.paper;

  return (
    <>
      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Server paper wallet
        </ObsidianText>
        {account === null && accountError ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
              Your server paper account could not be loaded. {paperApiErrorMessage(accountError)}
            </ObsidianText>
            <Pressable
              accessibilityLabel="Retry loading server paper account"
              accessibilityRole="button"
              onPress={onRefreshAccount}
              style={({ pressed }) => [
                styles.ghostButton,
                styles.retryButton,
                pressed && styles.walletActionPressed,
              ]}
            >
              <ObsidianText variant="label">Retry</ObsidianText>
            </Pressable>
          </ObsidianSurface>
        ) : (
          <PaperWalletCard
            balanceCaption="Paper SOL on your server account. No real SOL moves."
            isSaving={isCashSaving}
            onTransact={onTransact}
            readError={
              account && accountError
                ? 'Showing the last loaded balance. The latest refresh failed.'
                : null
            }
            ready={account !== null}
            wallet={{
              balanceLamports: account?.cashLamports ?? '0',
              transactions: [],
            }}
          />
        )}
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Positions
        </ObsidianText>
        {account && account.positions.some((p) => p.quantityAtomic !== '0') ? (
          <PaperPositionsList positions={account.positions} />
        ) : account === null && accountError ? (
          <EmptyStateCard
            description="Your server paper account could not be loaded, so your positions are unavailable right now rather than empty. Use Retry above when you are ready."
            icon={
              <Coins
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title="Positions could not be loaded"
          />
        ) : account === null && !accountError ? (
          <EmptyStateCard
            description="Loading your server paper positions."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading positions"
          />
        ) : (
          <EmptyStateCard
            description="Your server paper fills will appear here once you confirm a buy or sell. Quantities, cost basis, and profit come from the server ledger."
            icon={
              <Coins
                color={palette.colors.accent}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title={paperCopy.positionsTitle}
          />
        )}
      </View>

      <View style={styles.section}>
        <ObsidianText accessibilityRole="header" style={styles.sectionTitle} variant="label">
          Activity
        </ObsidianText>
        {(orders?.length ?? 0) > 0 || (cashMovements?.length ?? 0) > 0 ? (
          <>
            {ordersError || cashError ? (
              <ObsidianSurface>
                <ObsidianText accessibilityLiveRegion="polite" variant="muted">
                  Showing your last loaded activity. The latest refresh failed, so this list may
                  be out of date.
                </ObsidianText>
              </ObsidianSurface>
            ) : null}
            <PaperActivityList cashMovements={cashMovements ?? []} orders={orders ?? []} />
            {hasMoreOrders || hasMoreCash ? (
              <View style={styles.retryButton}>
                {hasMoreOrders ? (
                  <Pressable
                    accessibilityLabel="Load more server paper orders"
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isLoadingMoreOrders }}
                    disabled={isLoadingMoreOrders}
                    onPress={onLoadMoreOrders}
                    style={({ pressed }) => [
                      styles.ghostButton,
                      pressed && styles.walletActionPressed,
                      isLoadingMoreOrders && styles.controlDisabled,
                    ]}
                  >
                    <ObsidianText variant="label">
                      {isLoadingMoreOrders ? 'Loading…' : 'Load more orders'}
                    </ObsidianText>
                  </Pressable>
                ) : null}
                {hasMoreCash ? (
                  <Pressable
                    accessibilityLabel="Load more paper cash movements"
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isLoadingMoreCash }}
                    disabled={isLoadingMoreCash}
                    onPress={onLoadMoreCash}
                    style={({ pressed }) => [
                      styles.ghostButton,
                      pressed && styles.walletActionPressed,
                      isLoadingMoreCash && styles.controlDisabled,
                    ]}
                  >
                    <ObsidianText variant="label">
                      {isLoadingMoreCash ? 'Loading…' : 'Load more cash movements'}
                    </ObsidianText>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </>
        ) : (ordersError || cashError) && orders === null && cashMovements === null ? (
          <ObsidianSurface>
            <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
              Your server paper activity could not be loaded.{' '}
              {paperApiErrorMessage(ordersError ?? cashError)}
            </ObsidianText>
            <Pressable
              accessibilityLabel="Retry loading server paper activity"
              accessibilityRole="button"
              onPress={() => {
                onRefreshOrders();
                onRefreshCash();
              }}
              style={({ pressed }) => [
                styles.ghostButton,
                styles.retryButton,
                pressed && styles.walletActionPressed,
              ]}
            >
              <ObsidianText variant="label">Retry</ObsidianText>
            </Pressable>
          </ObsidianSurface>
        ) : orders === null || cashMovements === null ? (
          <EmptyStateCard
            description="Loading your server paper activity."
            icon={<ActivityIndicator color={palette.colors.accent} />}
            title="Loading activity"
          />
        ) : (
          <EmptyStateCard
            description="Signed-in paper deposits, withdrawals, and orders will appear here after you move cash or confirm a buy or sell."
            icon={
              <Clock
                color={palette.colors.textMuted}
                height={palette.spacing.icon}
                width={palette.spacing.icon}
              />
            }
            title={paperCopy.activityTitle}
          />
        )}
      </View>
    </>
  );
}

/**
 * Signed-in Activity: paper cash movements and order fills merged in
 * time order so balance changes always have a matching history row.
 */
function PaperActivityList({
  cashMovements,
  orders,
}: {
  cashMovements: PaperCashMovement[];
  orders: PaperOrderResult[];
}) {
  const styles = usePaletteStyles(createStyles);

  type ActivityRowData =
    | { kind: 'order'; occurredAt: string; order: PaperOrderResult }
    | { kind: 'cash'; occurredAt: string; movement: PaperCashMovement };

  const rows: ActivityRowData[] = [
    ...orders.map((order): ActivityRowData => ({ kind: 'order', occurredAt: order.occurredAt, order })),
    ...cashMovements.map(
      (movement): ActivityRowData => ({ kind: 'cash', occurredAt: movement.occurredAt, movement }),
    ),
  ].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {rows.map((row) =>
          row.kind === 'order' ? (
            <View key={row.order.id} style={styles.activityRow}>
              <View style={styles.activityDetails}>
                <ObsidianText variant="label">
                  {row.order.side === 'buy' ? 'Paper buy' : 'Paper sell'} ·{' '}
                  {shortMintLabel(row.order.mint)}
                </ObsidianText>
                <ObsidianText variant="muted">
                  {formatAtomicAmount(row.order.tokenQuantityAtomic, row.order.tokenDecimals)}{' '}
                  tokens · {formatTimestamp(row.order.occurredAt)}
                </ObsidianText>
              </View>
              <View style={styles.activityValues}>
                <ObsidianText variant="label">
                  {row.order.side === 'buy' ? '-' : '+'}
                  {formatSolAmount(row.order.grossSolLamports)}
                </ObsidianText>
              </View>
            </View>
          ) : (
            <View key={`cash:${row.movement.idempotencyKey}`} style={styles.activityRow}>
              <View style={styles.activityDetails}>
                <ObsidianText variant="label">
                  {row.movement.direction === 'deposit' ? 'Paper deposit' : 'Paper withdrawal'}
                </ObsidianText>
                <ObsidianText variant="muted">{formatTimestamp(row.movement.occurredAt)}</ObsidianText>
              </View>
              <View style={styles.activityValues}>
                <ObsidianText variant="label">
                  {row.movement.direction === 'deposit' ? '+' : '-'}
                  {formatSolAmount(row.movement.amountLamports)}
                </ObsidianText>
              </View>
            </View>
          ),
        )}
      </View>
    </ObsidianSurface>
  );
}

type PaperWalletCardProps = {
  wallet: PaperWallet;
  ready: boolean;
  isSaving: boolean;
  readError: string | null;
  onTransact: (direction: WalletDirection, amountSol: string) => Promise<string | null>;
  /** Where the balance lives; the device card keeps its on-device copy. */
  balanceCaption?: string;
};

function PaperWalletCard({
  wallet,
  ready,
  isSaving,
  readError,
  onTransact,
  balanceCaption = 'Paper SOL on this device only. No real SOL moves.',
}: PaperWalletCardProps) {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [action, setAction] = useState<WalletDirection | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const balance = BigInt(wallet.balanceLamports);
  const controlsDisabled = !ready || isSaving;

  const selectAction = (direction: WalletDirection) => {
    setAction((current) => (current === direction ? null : direction));
    setError(null);
    setSuccess(null);
  };

  const confirm = async () => {
    if (!action || controlsDisabled) {
      return;
    }
    const parsed = parseSolToLamports(amount);
    const resultError = await onTransact(action, amount);
    if (resultError) {
      setError(resultError);
      setSuccess(null);
      return;
    }
    const formatted = parsed.ok ? formatSolAmount(parsed.lamports) : `${amount.trim()} SOL`;
    setSuccess(action === 'deposit' ? `Deposited ${formatted}.` : `Withdrew ${formatted}.`);
    setError(null);
    setAmount('');
    setAction(null);
  };

  return (
    <ObsidianSurface>
      <View style={styles.walletSummary}>
        <ObsidianText variant="label">Paper wallet balance</ObsidianText>
        <ObsidianText accessibilityLiveRegion="polite" selectable variant="heading">
          {ready ? formatSolAmount(balance) : 'Loading…'}
        </ObsidianText>
        <ObsidianText variant="bodySecondary">{balanceCaption}</ObsidianText>
        {readError ? (
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            {readError}
          </ObsidianText>
        ) : null}
      </View>

      <View style={styles.actionRow}>
        {(['deposit', 'withdraw'] as const).map((direction) => {
          const selected = action === direction;
          const label = direction === 'deposit' ? 'Deposit' : 'Withdraw';
          return (
            <Pressable
              accessibilityLabel={label}
              accessibilityRole="button"
              accessibilityState={{ disabled: controlsDisabled, selected }}
              disabled={controlsDisabled}
              key={direction}
              onPress={() => selectAction(direction)}
              style={({ pressed }) => [
                styles.walletAction,
                selected && styles.walletActionSelected,
                pressed && styles.walletActionPressed,
                controlsDisabled && styles.controlDisabled,
              ]}
            >
              <ObsidianText variant="label">{label}</ObsidianText>
            </Pressable>
          );
        })}
      </View>

      {success ? (
        <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
          {success}
        </ObsidianText>
      ) : null}

      {action ? (
        <View style={styles.form}>
          <ObsidianText variant="label">
            {action === 'deposit' ? 'Deposit amount' : 'Withdrawal amount'}
          </ObsidianText>
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel="Amount in SOL"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!controlsDisabled}
              keyboardType="decimal-pad"
              onChangeText={(value) => {
                setAmount(value);
                setError(null);
              }}
              onSubmitEditing={() => void confirm()}
              placeholder="0.0"
              placeholderTextColor={palette.colors.textMuted}
              returnKeyType="done"
              style={styles.amountInput}
              value={amount}
            />
            <ObsidianText variant="muted">SOL</ObsidianText>
            {action === 'withdraw' && balance > 0n ? (
              <Pressable
                accessibilityLabel="Use full balance"
                accessibilityRole="button"
                disabled={controlsDisabled}
                onPress={() => {
                  setAmount(formatLamportsToSol(balance));
                  setError(null);
                }}
                style={({ pressed }) => [
                  styles.maxButton,
                  pressed && styles.walletActionPressed,
                  controlsDisabled && styles.controlDisabled,
                ]}
              >
                <ObsidianText variant="label">Max</ObsidianText>
              </Pressable>
            ) : null}
          </View>
          <ObsidianText variant="muted">
            {action === 'withdraw'
              ? `Available ${formatSolAmount(balance)}. Up to 9 decimal places.`
              : 'Up to 9 decimal places.'}
          </ObsidianText>
          {error ? (
            <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
              {error}
            </ObsidianText>
          ) : null}
          <View style={styles.formActions}>
            <Pressable
              accessibilityLabel="Cancel"
              accessibilityRole="button"
              disabled={controlsDisabled}
              onPress={() => {
                setAction(null);
                setError(null);
              }}
              style={({ pressed }) => [
                styles.ghostButton,
                pressed && styles.walletActionPressed,
                controlsDisabled && styles.controlDisabled,
              ]}
            >
              <ObsidianText variant="label">Cancel</ObsidianText>
            </Pressable>
            <Pressable
              accessibilityLabel={
                action === 'deposit' ? 'Confirm deposit' : 'Confirm withdrawal'
              }
              accessibilityRole="button"
              accessibilityState={{ disabled: controlsDisabled }}
              disabled={controlsDisabled}
              onPress={() => void confirm()}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
                controlsDisabled && styles.controlDisabled,
              ]}
            >
              <ObsidianText style={styles.primaryButtonLabel} variant="label">
                {isSaving
                  ? 'Saving…'
                  : action === 'deposit'
                    ? 'Confirm deposit'
                    : 'Confirm withdrawal'}
              </ObsidianText>
            </Pressable>
          </View>
        </View>
      ) : null}
    </ObsidianSurface>
  );
}

function PaperPositionsList({ positions }: { positions: PaperPosition[] }) {
  const styles = usePaletteStyles(createStyles);
  const open = positions.filter((p) => p.quantityAtomic !== '0');

  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {open.map((position) => (
          <View key={position.mint} style={styles.activityRow}>
            <View style={styles.activityDetails}>
              <ObsidianText variant="label">
                {position.symbol ? `$${position.symbol}` : 'Token'}
              </ObsidianText>
              <ObsidianText variant="muted">
                Cost basis {formatSolAmount(position.costBasisLamports)}
              </ObsidianText>
              {position.realizedPnlLamports !== '0' ? (
                <ObsidianText variant="muted">
                  Realized {formatSolAmount(position.realizedPnlLamports)}
                </ObsidianText>
              ) : null}
            </View>
            <ObsidianText variant="label">
              {formatAtomicAmount(position.quantityAtomic, position.tokenDecimals)}
              {position.symbol ? ` ${position.symbol}` : ''}
            </ObsidianText>
          </View>
        ))}
      </View>
    </ObsidianSurface>
  );
}

function WalletActivityList({ transactions }: { transactions: WalletTransaction[] }) {
  const styles = usePaletteStyles(createStyles);

  return (
    <ObsidianSurface>
      <View style={styles.activityList}>
        {transactions.map((transaction) => (
          <View key={transaction.id} style={styles.activityRow}>
            <View style={styles.activityDetails}>
              <ObsidianText variant="label">
                {transaction.direction === 'deposit' ? 'Deposit' : 'Withdrawal'}
              </ObsidianText>
              <ObsidianText variant="muted">
                {formatTimestamp(transaction.occurredAt)}
              </ObsidianText>
            </View>
            <View style={styles.activityValues}>
              <ObsidianText variant="label">
                {transaction.direction === 'deposit' ? '+' : '-'}
                {formatSolAmount(transaction.amountLamports)}
              </ObsidianText>
              <ObsidianText variant="muted">
                Balance {formatSolAmount(transaction.balanceAfterLamports)}
              </ObsidianText>
            </View>
          </View>
        ))}
      </View>
    </ObsidianSurface>
  );
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

type ModeOptionProps = {
  mode: PortfolioMode;
  selected: boolean;
  onSelect: (mode: PortfolioMode) => void;
};

function ModeOption({ mode, selected, onSelect }: ModeOptionProps) {
  const styles = usePaletteStyles(createStyles);

  return (
    <Pressable
      accessibilityLabel={PORTFOLIO_MODE_LABELS[mode]}
      accessibilityRole="radio"
      aria-checked={selected}
      aria-selected={selected}
      onPress={() => onSelect(mode)}
      style={({ pressed }) => [
        styles.modeOption,
        selected && styles.modeOptionSelected,
        pressed && styles.modeOptionPressed,
      ]}
    >
      <ObsidianText variant="label">{PORTFOLIO_MODE_LABELS[mode]}</ObsidianText>
    </Pressable>
  );
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    section: {
      gap: palette.spacing.small,
    },
    sectionTitle: {
      paddingHorizontal: palette.spacing.small,
    },
    modeRow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    modeOption: {
      alignItems: 'center',
      borderColor: 'transparent',
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flex: 1,
      gap: palette.spacing.small,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    modeOptionSelected: {
      backgroundColor: palette.colors.selection,
      borderColor: palette.colors.accent,
    },
    modeOptionPressed: {
      backgroundColor: palette.colors.selection,
    },
    walletSummary: {
      alignSelf: 'stretch',
      gap: palette.spacing.small,
    },
    actionRow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    walletAction: {
      alignItems: 'center',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    walletActionSelected: {
      borderColor: palette.colors.accent,
      backgroundColor: palette.colors.selection,
    },
    walletActionPressed: {
      backgroundColor: palette.colors.selection,
    },
    controlDisabled: {
      opacity: 0.5,
    },
    form: {
      alignSelf: 'stretch',
      gap: palette.spacing.small,
    },
    inputRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    amountInput: {
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      color: palette.colors.text,
      flex: 1,
      fontFamily: palette.fonts.regular,
      fontSize: palette.type.body,
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.medium,
    },
    maxButton: {
      alignItems: 'center',
      borderRadius: palette.radius.card,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      minWidth: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    errorText: {
      color: palette.colors.error,
      fontFamily: palette.fonts.semibold,
    },
    formActions: {
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    ghostButton: {
      alignItems: 'center',
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      flex: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    primaryButton: {
      alignItems: 'center',
      backgroundColor: palette.colors.accent,
      borderRadius: palette.radius.card,
      flex: 2,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    primaryButtonPressed: {
      opacity: 0.85,
    },
    primaryButtonLabel: {
      color: palette.colors.onAccent,
    },
    retryButton: {
      alignSelf: 'flex-start',
      marginTop: palette.spacing.small,
    },
    activityList: {
      alignSelf: 'stretch',
      gap: palette.spacing.card,
    },
    activityRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
    },
    activityDetails: {
      flex: 1,
      gap: palette.spacing.small,
    },
    activityValues: {
      alignItems: 'flex-end',
      flexShrink: 1,
      gap: palette.spacing.small,
    },
    watchedRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
      justifyContent: 'space-between',
      minHeight: palette.spacing.touchTarget,
    },
  });
}
