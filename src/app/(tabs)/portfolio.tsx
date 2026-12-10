import { Clock, Coins, Lock } from 'iconoir-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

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
import { formatAtomicAmount, type PaperPosition } from '@/features/portfolio/paper-ledger';
import { usePaperAccount } from '@/features/portfolio/use-paper-account';
import {
  formatLamportsToSol,
  formatSolAmount,
  parseSolToLamports,
  type PaperWallet,
  type WalletDirection,
  type WalletTransaction,
} from '@/features/portfolio/wallet';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';

const LOCK_ICON_SIZE = 18;

export default function PortfolioScreen() {
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const [mode, setMode] = useState<PortfolioMode>(DEFAULT_PORTFOLIO_MODE);
  const copy = PORTFOLIO_MODE_COPY[mode];
  const paperCopy = PORTFOLIO_MODE_COPY.paper;
  const paperWallet = usePaperAccount();

  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label={copy.statusLabel} />
          <ObsidianStatusLabel label={copy.connectionLabel} tone="secondary" />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          Portfolio
        </ObsidianText>
        <ObsidianText selectable variant="bodySecondary">
          Paper funds stay on this device and never move real SOL. Live balances appear only
          after authentication is connected.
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

      {mode === 'paper' ? (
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
      ) : (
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
      )}
    </ObsidianScreen>
  );
}

type PaperWalletCardProps = {
  wallet: PaperWallet;
  ready: boolean;
  isSaving: boolean;
  readError: string | null;
  onTransact: (direction: WalletDirection, amountSol: string) => Promise<string | null>;
};

function PaperWalletCard({
  wallet,
  ready,
  isSaving,
  readError,
  onTransact,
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
        <ObsidianText variant="bodySecondary">
          Paper SOL on this device only. No real SOL moves.
        </ObsidianText>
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
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const isLiveLocked = mode === 'live';

  return (
    <Pressable
      accessibilityLabel={isLiveLocked ? 'Live, locked' : PORTFOLIO_MODE_LABELS[mode]}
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
      {isLiveLocked ? (
        <View aria-hidden>
          <Lock
            color={palette.colors.textMuted}
            height={LOCK_ICON_SIZE}
            width={LOCK_ICON_SIZE}
          />
        </View>
      ) : null}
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
      color: palette.colors.text,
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
  });
}
