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
import { fetchTokenPrice, type TokenPrice } from '@/features/market/price';
import { useAuth } from '@/features/auth/auth-provider';
import {
  connectLiveWallet,
  executeLiveOrder,
  executePumpLiveOrder,
} from '@/features/portfolio/live-execution';
import { liveOrderApiErrorMessage } from '@/features/portfolio/server-client';
import type { LiveOrderCreate, LivePumpOrderCreate } from '@/features/portfolio/contracts';
import { parseSolToLamports } from '@/features/portfolio/wallet';
import { parseTokenAmount } from '@/features/portfolio/paper-ledger';
import { useAppearance } from '@/features/settings/appearance-provider';
import { usePaletteStyles } from '@/hooks/use-palette-styles';
import { ApiError } from '@/services/data-api';

const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

type LiveSide = 'buy' | 'sell';

export default function LiveTradeScreen() {
  const { mintAddress } = useLocalSearchParams<{ mintAddress?: string }>();
  const { palette } = useAppearance();
  const styles = usePaletteStyles(createStyles);
  const auth = useAuth();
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

  const [side, setSide] = useState<LiveSide | null>(null);
  const [amount, setAmount] = useState('');
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (mint.length === 0) {
    return (
      <ObsidianScreen>
        <EmptyStateCard
          description="Select a token in Discover to trade it live. No order has been placed."
          icon={<CandlestickChart color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="A live trade needs real token data."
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
          icon={<CandlestickChart color={palette.colors.accent} height={palette.spacing.icon} width={palette.spacing.icon} />}
          title="Token details are unavailable"
        />
        <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
      </ObsidianScreen>
    );
  }

  if (!tokenQuery.data) return null;
  const token = tokenQuery.data;
  const price = priceQuery.data;
  const tokenDecimals = price?.tokenDecimals ?? null;
  const signedIn = auth.status === 'signed-in';

  const connectWallet = async () => {
    setIsConnecting(true);
    setError(null);
    try {
      const address = await connectLiveWallet();
      setWalletAddress(address);
    } catch (walletError) {
      const message =
        walletError instanceof Error && walletError.message
          ? walletError.message
          : 'The wallet could not be connected. Use an MWA-compatible wallet on a development build.';
      setError(message);
    } finally {
      setIsConnecting(false);
    }
  };

  const submitOrder = async () => {
    if (!side || isSubmitting) return;
    setError(null);
    setSignature(null);

    if (!signedIn) {
      setError('Sign in is required for live trading.');
      return;
    }
    if (!walletAddress) {
      setError('Connect a wallet before submitting.');
      return;
    }
    const taker = walletAddress;

    const graduated = price?.status === 'completed';
    const onCurve = price?.status === 'fresh';
    if (!graduated && !onCurve) {
      setError('No spot price is available for this token yet, so it cannot be traded.');
      return;
    }

    if (!graduated) {
      // Pump.fun bonding curve: amount is the decimal the user entered.
      if (!(Number(amount) > 0)) {
        setError('Enter an amount greater than zero.');
        return;
      }
    } else {
      if (side === 'buy') {
        const parsed = parseSolToLamports(amount);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
      } else {
        if (tokenDecimals === null) {
          setError('Token decimals are unavailable, so a sell cannot be sized.');
          return;
        }
        const parsed = parseTokenAmount(amount, tokenDecimals);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
      }
    }

    const accessToken = await auth.getAccessToken();
    if (!accessToken) {
      setError('Sign in is required for live trading.');
      return;
    }

    setIsSubmitting(true);
    try {
      let txSignature: string;
      if (graduated) {
        let inputMint: string;
        let outputMint: string;
        let atomicAmount: string;
        if (side === 'buy') {
          const parsed = parseSolToLamports(amount);
          if (!parsed.ok) throw new Error(parsed.error);
          inputMint = WRAPPED_SOL_MINT;
          outputMint = token.mint;
          atomicAmount = parsed.lamports.toString();
        } else {
          const parsed = parseTokenAmount(amount, tokenDecimals!);
          if (!parsed.ok) throw new Error(parsed.error);
          inputMint = token.mint;
          outputMint = WRAPPED_SOL_MINT;
          atomicAmount = parsed.atomic.toString();
        }
        const input: LiveOrderCreate = {
          inputMint,
          outputMint,
          amount: atomicAmount,
          taker,
        };
        ({ signature: txSignature } = await executeLiveOrder(accessToken, input));
      } else {
        const input: LivePumpOrderCreate = {
          mint: token.mint,
          side,
          amount,
          denominatedInSol: side === 'buy',
          taker,
          slippage: 10,
        };
        ({ signature: txSignature } = await executePumpLiveOrder(accessToken, input));
      }
      setSignature(txSignature);
      setAmount('');
      setSide(null);
    } catch (orderError) {
      if (orderError instanceof ApiError) {
        setError(liveOrderApiErrorMessage(orderError));
      } else if (orderError instanceof Error && orderError.message) {
        setError(orderError.message);
      } else {
        setError('The wallet could not sign this transaction.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ObsidianScreen>
      <ObsidianSurface emphasized>
        <View style={styles.statusRow}>
          <ObsidianStatusLabel label="Live mode" />
          <ObsidianStatusLabel label="Real SOL moves" tone="secondary" />
        </View>
        <ObsidianText accessibilityRole="header" variant="heading">
          {token.name}
        </ObsidianText>
        <ObsidianText variant="label">${token.symbol}</ObsidianText>
        <ObsidianText variant="bodySecondary">
          Live trading submits a real on-chain swap. The server prepares an
          unsigned transaction; your wallet signs it on device. No private key
          leaves the device.
        </ObsidianText>
      </ObsidianSurface>

      {!signedIn ? (
        <ObsidianSurface>
          <ObsidianText variant="supporting">
            Sign in is required for live trading.
          </ObsidianText>
          <ObsidianActionLink href="/(auth)/sign-in" label="Sign in" />
        </ObsidianSurface>
      ) : null}

      <ObsidianSurface>
        <ObsidianText accessibilityRole="header" variant="label">
          Wallet
        </ObsidianText>
        <ObsidianText variant="supporting">
          {walletAddress ? walletAddress : 'No wallet connected yet.'}
        </ObsidianText>
        <Pressable
          accessibilityLabel="Connect wallet"
          accessibilityRole="button"
          disabled={isConnecting}
          onPress={() => void connectWallet()}
          style={({ pressed }) => [
            styles.actionButton,
            pressed && styles.actionButtonPressed,
            isConnecting && styles.disabledButton,
          ]}
        >
          <ObsidianText style={styles.actionButtonLabel} variant="label">
            {isConnecting ? 'Connecting…' : walletAddress ? 'Reconnect wallet' : 'Connect wallet'}
          </ObsidianText>
        </Pressable>
        <ObsidianText variant="muted">
          Requires an MWA-compatible wallet on a native development build. Expo
          Go cannot sign.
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
                onPress={() => {
                  setSide(option);
                  setError(null);
                  setSignature(null);
                }}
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
                onChangeText={(value) => {
                  setAmount(value);
                  setError(null);
                  setSignature(null);
                }}
                placeholder="0.0"
                placeholderTextColor={palette.colors.textMuted}
                returnKeyType="done"
                style={styles.amountInput}
                value={amount}
              />
              <ObsidianText variant="muted">
                {side === 'buy' ? 'SOL' : token.symbol}
              </ObsidianText>
            </View>
            <ObsidianText variant="muted">
              {side === 'buy'
                ? 'Up to 9 decimal places.'
                : tokenDecimals !== null
                  ? `Up to ${tokenDecimals} decimal places.`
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
          accessibilityLabel="Submit live order"
          accessibilityRole="button"
          disabled={isSubmitting || isConnecting || !side || !signedIn || !walletAddress}
          onPress={() => void submitOrder()}
          style={({ pressed }) => [
            styles.submitButton,
            pressed && styles.submitButtonPressed,
            (isSubmitting || isConnecting || !side || !signedIn || !walletAddress) && styles.disabledButton,
          ]}
        >
          <ObsidianText style={styles.submitButtonLabel} variant="label">
            {isSubmitting
              ? 'Submitting…'
              : isConnecting
                ? 'Connecting…'
                : 'Submit live order'}
          </ObsidianText>
        </Pressable>
      </ObsidianSurface>

      {signature ? (
        <ObsidianSurface>
          <ObsidianText accessibilityLiveRegion="polite" variant="supporting">
            Live order submitted. Transaction signature: {signature}
          </ObsidianText>
        </ObsidianSurface>
      ) : null}

      <ObsidianActionLink href="/(tabs)/discover" label="Back to Discover" />
    </ObsidianScreen>
  );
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
      color: palette.colors.error,
      fontFamily: palette.fonts.semibold,
    },
    actionButton: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: palette.colors.raised,
      borderColor: palette.colors.border,
      borderRadius: palette.radius.card,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    actionButtonPressed: {
      backgroundColor: palette.colors.selection,
    },
    actionButtonLabel: {
      color: palette.colors.text,
    },
    submitButton: {
      alignItems: 'center',
      alignSelf: 'stretch',
      backgroundColor: palette.colors.accent,
      borderRadius: palette.radius.card,
      justifyContent: 'center',
      minHeight: palette.spacing.touchTarget,
      paddingHorizontal: palette.spacing.small,
    },
    submitButtonPressed: {
      opacity: 0.85,
    },
    submitButtonLabel: {
      color: palette.colors.onAccent,
    },
    disabledButton: {
      opacity: 0.6,
    },
  });
}
