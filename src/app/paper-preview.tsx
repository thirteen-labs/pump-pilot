import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { CandlestickChart } from 'iconoir-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ObsidianActionLink } from '@/components/obsidian-action-link';
import { EmptyStateCard, ObsidianSurface } from '@/components/obsidian-card';
import { ObsidianScreen } from '@/components/obsidian-screen';
import { ObsidianStatusLabel } from '@/components/obsidian-status-label';
import { ObsidianText } from '@/components/obsidian-text';
import type { AppPalette } from '@/constants/theme';
import { fetchMarketToken } from '@/features/market/api';
import type { MarketToken } from '@/features/market/contracts';
import {
  estimateSolForTokenAtomic,
  estimateTokenAtomicForSol,
  fetchTokenPrice,
  type TokenPrice,
} from '@/features/market/price';
import {
  formatAtomicAmount,
  parseTokenAmount,
  type PaperFillSide,
} from '@/features/portfolio/paper-ledger';
import { usePaperAccount } from '@/features/portfolio/use-paper-account';
import { createPaperIdempotencyKey, paperApiErrorMessage } from '@/features/portfolio/server-client';
import { useServerPaperAccount } from '@/features/portfolio/use-server-paper';
import { formatSolAmount, parseSolToLamports } from '@/features/portfolio/wallet';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError } from '@/services/data-api';

const QUOTE_TTL_MS = 60_000;

type PaperQuote = {
  /**
   * One key per quote: a retry of the same confirm reuses it, so the
   * server returns the original fill instead of double-filling (spec
   * 0018 AC3). Editing side or amount discards the quote and its key.
   */
  idempotencyKey: string;
  side: PaperFillSide;
  /** Buy: SOL spent. Sell: token atomic amount. */
  inputAtomic: bigint;
  /** Buy: estimated token atomic. Sell: estimated SOL lamports. */
  estimatedAtomic: bigint;
  tokenDecimals: number;
  spotSolPerToken: string;
  observedAt: string;
};

export default function PaperPreviewScreen() {
  const { mintAddress } = useLocalSearchParams<{ mintAddress?: string }>();
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const mint = typeof mintAddress === 'string' ? mintAddress.trim() : '';

  const tokenQuery = useQuery<MarketToken, ApiError>({
    queryKey: ['market-token', mint],
    queryFn: ({ signal }) => fetchMarketToken(mint, { signal }),
    enabled: mint.length > 0,
    retry: false,
  });
  const priceQuery = useQuery<TokenPrice, ApiError>({
    queryKey: ['token-price', mint],
    queryFn: ({ signal }) => fetchTokenPrice(mint, signal),
    enabled: mint.length > 0,
    retry: false,
  });

  const paperAccount = usePaperAccount();
  // Signed-in use executes on the server paper account (spec 0018);
  // signed-out use keeps the on-device path exactly as before.
  const serverPaper = useServerPaperAccount();
  const serverMode = serverPaper.signedIn;
  const [side, setSide] = useState<PaperFillSide | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<PaperQuote | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  if (mint.length === 0) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Select a token in Discover to preview it. No order has been placed."
          icon={
            <CandlestickChart
              color={palette.colors.accent}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          }
          title="A preview needs real token data."
        />
        <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
      </ObsidianScreen>
    );
  }

  if (tokenQuery.isLoading) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Checking the market record for this token."
          icon={<ActivityIndicator color={palette.colors.accent} />}
          title="Loading token details"
        />
      </ObsidianScreen>
    );
  }

  if (tokenQuery.error && !tokenQuery.data) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description={tokenQuery.error.message}
          icon={
            <CandlestickChart
              color={palette.colors.accent}
              height={palette.spacing.icon}
              width={palette.spacing.icon}
            />
          }
          title="Token details are unavailable"
        />
        <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
      </ObsidianScreen>
    );
  }

  if (!tokenQuery.data) return null;
  const token = tokenQuery.data;
  const price = priceQuery.data;

  const position = serverMode
    ? serverPaper.account?.positions.find((p) => p.mint === token.mint)
    : paperAccount.positions.find((p) => p.mint === token.mint);
  const heldAtomic = position ? BigInt(position.quantityAtomic) : 0n;
  const heldText =
    serverMode && !serverPaper.account
      ? 'Loading…'
      : position
        ? `${formatAtomicAmount(position.quantityAtomic, position.tokenDecimals)} ${token.symbol}`
        : 'None recorded';
  const serverAccountUnavailableText = serverPaper.accountError
    ? 'Your server paper account could not be loaded. Refresh or try again before ordering.'
    : 'Your server paper account is still loading. Try again in a moment.';

  const selectSide = (next: PaperFillSide) => {
    setSide(next);
    setError(null);
    setQuote(null);
    setResult(null);
  };

  const changeAmount = (value: string) => {
    setAmount(value);
    setError(null);
    setQuote(null);
    setResult(null);
  };

  const previewOrder = () => {
    if (!side) {
      setError('Select Buy or Sell first.');
      return;
    }
    if (!price || price.status !== 'fresh' || !price.spotSolPerToken || price.tokenDecimals === null) {
      setError(
        price?.status === 'completed'
          ? 'This token has graduated from its bonding curve, so no bonding-curve paper quote exists. No order was placed.'
          : priceQuery.error
            ? `The spot price could not be loaded. ${priceQuery.error.message}`
            : 'No spot price is available for this token yet, so no quote can be generated.',
      );
      return;
    }

    if (side === 'buy') {
      const parsed = parseSolToLamports(amount);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      const balance = serverMode
        ? serverPaper.account
          ? BigInt(serverPaper.account.cashLamports)
          : null
        : BigInt(paperAccount.wallet.balanceLamports);
      if (balance === null) {
        setError(serverAccountUnavailableText);
        return;
      }
      if (parsed.lamports > balance) {
        setError(`Insufficient paper balance. Available ${formatSolAmount(balance)}.`);
        return;
      }
      const estimated = estimateTokenAtomicForSol(price, parsed.lamports);
      if (estimated === null || estimated <= 0n) {
        setError('The estimated output is too small to quote. No order was placed.');
        return;
      }
      setQuote({
        idempotencyKey: createPaperIdempotencyKey('order'),
        side,
        inputAtomic: parsed.lamports,
        estimatedAtomic: estimated,
        tokenDecimals: price.tokenDecimals,
        spotSolPerToken: price.spotSolPerToken,
        observedAt: price.observedAt,
      });
    } else {
      const parsed = parseTokenAmount(amount, price.tokenDecimals);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      if (serverMode && !serverPaper.account) {
        setError(serverAccountUnavailableText);
        return;
      }
      if (parsed.atomic > heldAtomic) {
        setError(
          `Insufficient paper position. Available ${formatAtomicAmount(heldAtomic, price.tokenDecimals)} ${token.symbol}.`,
        );
        return;
      }
      const estimated = estimateSolForTokenAtomic(price, parsed.atomic);
      if (estimated === null || estimated <= 0n) {
        setError('The estimated output is too small to quote. No order was placed.');
        return;
      }
      setQuote({
        idempotencyKey: createPaperIdempotencyKey('order'),
        side,
        inputAtomic: parsed.atomic,
        estimatedAtomic: estimated,
        tokenDecimals: price.tokenDecimals,
        spotSolPerToken: price.spotSolPerToken,
        observedAt: price.observedAt,
      });
    }
    setError(null);
    setResult(null);
  };

  const confirmOrder = async () => {
    if (!quote || isSubmitting) return;

    if (Date.now() - Date.parse(quote.observedAt) > QUOTE_TTL_MS) {
      setQuote(null);
      setError('This quote has expired. Preview the order again to get a fresh quote.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      if (serverMode) {
        // The server re-reads the spot price and reports the actual
        // fill, so the result copy uses the response values, not the
        // quote estimate. On failure the quote (and its idempotency
        // key) is kept: retrying is safe, editing discards both.
        try {
          const order = await serverPaper.placeOrder({
            idempotencyKey: quote.idempotencyKey,
            mint: token.mint,
            side: quote.side,
            ...(quote.side === 'buy'
              ? { solLamports: quote.inputAtomic.toString() }
              : { tokenAtomic: quote.inputAtomic.toString() }),
          });
          const alreadyRecorded = order.duplicate ? ' (already recorded on the server)' : '';
          setResult(
            order.side === 'buy'
              ? `Paper buy confirmed${alreadyRecorded}: ${formatAtomicAmount(order.tokenQuantityAtomic, order.tokenDecimals)} ${token.symbol} for ${formatSolAmount(order.grossSolLamports)}. Executed at the live spot price with a zero swap fee.`
              : `Paper sell confirmed${alreadyRecorded}: ${formatAtomicAmount(order.tokenQuantityAtomic, order.tokenDecimals)} ${token.symbol} for ${formatSolAmount(order.grossSolLamports)}. Executed at the live spot price with a zero swap fee.`,
          );
          setQuote(null);
          setAmount('');
          setSide(null);
        } catch (orderError) {
          setError(paperApiErrorMessage(orderError));
        }
        return;
      }
      const fillError = await paperAccount.executeConfirmedFill({
        mint: token.mint,
        symbol: token.symbol,
        name: token.name,
        side: quote.side,
        tokenQuantityAtomic:
          quote.side === 'buy'
            ? quote.estimatedAtomic.toString()
            : quote.inputAtomic.toString(),
        tokenDecimals: quote.tokenDecimals,
        grossSolLamports:
          quote.side === 'buy'
            ? quote.inputAtomic.toString()
            : quote.estimatedAtomic.toString(),
        swapFeeLamports: '0',
      });
      if (fillError) {
        setError(fillError);
        return;
      }
      setResult(
        quote.side === 'buy'
          ? `Paper buy confirmed: ${formatAtomicAmount(quote.estimatedAtomic, quote.tokenDecimals)} ${token.symbol} for ${formatSolAmount(quote.inputAtomic)}.`
          : `Paper sell confirmed: ${formatAtomicAmount(quote.inputAtomic, quote.tokenDecimals)} ${token.symbol} for ${formatSolAmount(quote.estimatedAtomic)}.`,
      );
      setQuote(null);
      setAmount('');
      setSide(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label="Paper mode" />
          <ObsidianStatusLabel label="No real SOL moves" tone="secondary" />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          {token.name}
        </ObsidianText>
        <ObsidianText variant="label">${token.symbol}</ObsidianText>
        <ObsidianText variant="bodySecondary">
          {serverMode
            ? 'Paper trading on your server paper account. This screen never connects a wallet, signs, or submits a blockchain transaction.'
            : 'Paper trading on this device only. This screen never connects a wallet, signs, or submits a blockchain transaction.'}
        </ObsidianText>
      </ObsidianSurface>

      <ObsidianSurface>
        <ObsidianText accessibilityRole="header" variant="label">
          Paper capacity
        </ObsidianText>
        <ObsidianText variant="supporting">
          {serverMode
            ? serverPaper.account
              ? `Available ${formatSolAmount(serverPaper.account.cashLamports)} on your server paper account.`
              : serverPaper.accountError
                ? 'Your server paper account could not be loaded.'
                : 'Loading your server paper account…'
            : paperAccount.ready
              ? `Available ${formatSolAmount(paperAccount.wallet.balanceLamports)}.`
              : 'Loading your paper wallet…'}
        </ObsidianText>
        <ObsidianText variant="supporting">
          Paper position in ${token.symbol}: {heldText}.
        </ObsidianText>
        <ObsidianText variant="muted">
          {serverMode
            ? 'Signed in: confirmed orders are recorded on the server and priced at the live spot read. No real SOL moves.'
            : 'Signed out: this on-device paper account needs no account. Sign in to use the server paper account.'}
        </ObsidianText>
      </ObsidianSurface>

      <ObsidianSurface>
        <ObsidianText accessibilityRole="header" variant="label">
          Order size
        </ObsidianText>
        <View style={styles.sideRow}>
          {(['buy', 'sell'] as const).map((option) => {
            const selected = side === option;
            return (
              <Pressable
                accessibilityLabel={option === 'buy' ? 'Buy' : 'Sell'}
                accessibilityRole="radio"
                aria-checked={selected}
                key={option}
                onPress={() => selectSide(option)}
                style={({ pressed }) => [
                  styles.sideOption,
                  selected && styles.sideOptionSelected,
                  pressed && styles.sideOptionPressed,
                ]}
              >
                <ObsidianText variant="label">
                  {option === 'buy' ? 'Buy' : 'Sell'}
                </ObsidianText>
              </Pressable>
            );
          })}
        </View>

        {side ? (
          <View style={styles.form}>
            <ObsidianText variant="label">
              {side === 'buy' ? 'Buy amount' : 'Sell amount'}
            </ObsidianText>
            <View style={styles.inputRow}>
              <TextInput
                accessibilityLabel={side === 'buy' ? 'Buy amount in SOL' : 'Sell amount in tokens'}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="decimal-pad"
                onChangeText={changeAmount}
                placeholder="0.0"
                placeholderTextColor={palette.colors.textMuted}
                returnKeyType="done"
                style={styles.amountInput}
                value={amount}
              />
              <ObsidianText variant="muted">{side === 'buy' ? 'SOL' : token.symbol}</ObsidianText>
            </View>
            <ObsidianText variant="muted">
              {side === 'buy'
                ? 'Up to 9 decimal places.'
                : price && price.tokenDecimals !== null
                  ? `Up to ${price.tokenDecimals} decimal places.`
                  : 'Token decimals load with the spot price.'}
            </ObsidianText>
          </View>
        ) : (
          <ObsidianText variant="muted">Choose Buy or Sell to enter an amount.</ObsidianText>
        )}

        {error ? (
          <ObsidianText accessibilityLiveRegion="polite" style={styles.errorText} variant="supporting">
            {error}
          </ObsidianText>
        ) : null}

        <Pressable
          accessibilityLabel="Preview order"
          accessibilityRole="button"
          onPress={previewOrder}
          style={({ pressed }) => [styles.previewButton, pressed && styles.previewButtonPressed]}
        >
          <ObsidianText style={styles.previewButtonLabel} variant="label">
            Preview order
          </ObsidianText>
        </Pressable>
      </ObsidianSurface>

      {quote ? (
        <ObsidianSurface>
          <ObsidianText accessibilityRole="header" variant="label">
            Review your paper quote
          </ObsidianText>
          <ObsidianText variant="bodySecondary">
            {quote.side === 'buy'
              ? `Buy ${formatAtomicAmount(quote.estimatedAtomic, quote.tokenDecimals)} ${token.symbol} (estimated) for ${formatSolAmount(quote.inputAtomic)}.`
              : `Sell ${formatAtomicAmount(quote.inputAtomic, quote.tokenDecimals)} ${token.symbol} for ${formatSolAmount(quote.estimatedAtomic)} (estimated).`}
          </ObsidianText>
          <ObsidianText variant="muted">
            Spot {quote.spotSolPerToken} SOL per token at {formatQuoteTime(quote.observedAt)}.{' '}
            {serverMode
              ? 'Server model: the server re-reads the spot price when you confirm and executes at that price with a zero swap fee.'
              : 'Paper model: executes at this spot estimate with no swap fee configured.'}{' '}
            Editing the amount or side discards this quote.
          </ObsidianText>
          <Pressable
            accessibilityLabel="Confirm paper order"
            accessibilityRole="button"
            accessibilityState={{ disabled: isSubmitting }}
            disabled={isSubmitting}
            onPress={() => void confirmOrder()}
            style={({ pressed }) => [
              styles.previewButton,
              pressed && styles.previewButtonPressed,
              isSubmitting && styles.disabledButton,
            ]}
          >
            <ObsidianText style={styles.previewButtonLabel} variant="label">
              {isSubmitting ? 'Confirming…' : 'Confirm paper order'}
            </ObsidianText>
          </Pressable>
        </ObsidianSurface>
      ) : null}

      {result ? (
        <ObsidianSurface>
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            {result}
          </ObsidianText>
        </ObsidianSurface>
      ) : null}

      <ObsidianActionLink href="/(tabs)/portfolio" label="View Paper Portfolio" />
      <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
    </ObsidianScreen>
  );
}

function formatQuoteTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'an unknown time';
  return date.toLocaleTimeString();
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    statusRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: palette.spacing.small,
    },
    sideRow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: palette.spacing.small,
    },
    sideOption: {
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
    sideOptionSelected: {
      borderColor: palette.colors.accent,
      backgroundColor: palette.colors.selection,
    },
    sideOptionPressed: {
      backgroundColor: palette.colors.selection,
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
    errorText: {
      color: palette.colors.text,
      fontFamily: palette.fonts.semibold,
    },
    previewButton: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: palette.colors.accent,
      borderRadius: palette.radius.card,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    previewButtonPressed: {
      opacity: 0.85,
    },
    disabledButton: {
      opacity: 0.6,
    },
    previewButtonLabel: {
      color: palette.colors.onAccent,
    },
  });
}
