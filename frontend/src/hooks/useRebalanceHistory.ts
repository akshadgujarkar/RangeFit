import { useEffect, useState } from "react";
import { usePublicClient, useChainId, useWatchContractEvent } from "wagmi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, type Address } from "viem";
import { DEFAULT_HOOK_ADDRESS, RangeFitHookAbi } from "../config/contracts";
import type { VaultData } from "./useRangeFitVault";

export interface RebalanceEvent {
  id: string;
  blockNumber: number;
  timestamp?: number;
  timeAgo: string;
  transactionHash?: `0x${string}`;
  oldTicks: [number, number];
  newTicks: [number, number];
  oldRange: [number, number];
  newRange: [number, number];
  oldLiquidity: bigint;
  newLiquidity: bigint;
  spotPrice: number;
  dustBps: number;
  feesSavedUsd: number;
  isInitialDeploy: boolean;
  swapAvoided: boolean;
  swapFeePaid: number;
  slippagePaid: number;
  reason:
    | "Initial Liquidity Deploy"
    | "Swapless Re-Range"
    | "Edge Threshold (20%)"
    | "Cooldown Expired"
    | "Manual Keeper"
    | "Idle Absorption";
}

const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

function tickToPrice(tick: number, decimalFactor: number): number {
  return Math.pow(1.0001, tick) * decimalFactor;
}

function sqrtPriceX96ToPrice(sqrtPriceX96: bigint, decimalFactor: number): number {
  const ratio = Number(sqrtPriceX96) / Math.pow(2, 96);
  return ratio * ratio * decimalFactor;
}

export function formatTimeAgo(timestampSec?: number, nowSec?: number): string {
  if (!timestampSec) return "Confirmed";
  const current = nowSec ?? Math.floor(Date.now() / 1000);
  const diff = Math.max(0, current - timestampSec);
  if (diff < 10) return "Just now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) {
    const mins = Math.floor(diff / 60);
    return `${mins} min${mins === 1 ? "" : "s"} ago`;
  }
  if (diff < 86400) {
    const hrs = Math.floor(diff / 3600);
    return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(diff / 86400);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// Offline fallback used only when no configured hook contract is reachable
const HISTORICAL_EVENTS: RebalanceEvent[] = [
  {
    id: "reb-006",
    blockNumber: 18452109,
    timeAgo: "14 mins ago",
    oldTicks: [-300, 180],
    newTicks: [-180, 300],
    oldRange: [2440.0, 2560.0],
    newRange: [2480.0, 2600.0],
    oldLiquidity: 172000000000000000000n,
    newLiquidity: 185000000000000000000n,
    spotPrice: 2540.25,
    dustBps: 18,
    feesSavedUsd: 160,
    isInitialDeploy: false,
    swapAvoided: true,
    swapFeePaid: 0,
    slippagePaid: 0,
    reason: "Edge Threshold (20%)",
  },
  {
    id: "reb-005",
    blockNumber: 18449830,
    timeAgo: "2 hours ago",
    oldTicks: [-420, 60],
    newTicks: [-300, 180],
    oldRange: [2400.0, 2520.0],
    newRange: [2440.0, 2560.0],
    oldLiquidity: 168000000000000000000n,
    newLiquidity: 172000000000000000000n,
    spotPrice: 2502.8,
    dustBps: 24,
    feesSavedUsd: 160,
    isInitialDeploy: false,
    swapAvoided: true,
    swapFeePaid: 0,
    slippagePaid: 0,
    reason: "Edge Threshold (20%)",
  },
  {
    id: "reb-004",
    blockNumber: 18445120,
    timeAgo: "8 hours ago",
    oldTicks: [-540, -60],
    newTicks: [-420, 60],
    oldRange: [2360.0, 2480.0],
    newRange: [2400.0, 2520.0],
    oldLiquidity: 164000000000000000000n,
    newLiquidity: 168000000000000000000n,
    spotPrice: 2465.1,
    dustBps: 12,
    feesSavedUsd: 160,
    isInitialDeploy: false,
    swapAvoided: true,
    swapFeePaid: 0,
    slippagePaid: 0,
    reason: "Idle Absorption",
  },
];

type VaultHistoryContext = Pick<
  VaultData,
  | "isConfigured"
  | "token0Decimals"
  | "token1Decimals"
  | "spotPrice"
  | "totalVaultValueUsd"
  | "refetch"
>;

export function useRebalanceHistory(vault?: Partial<VaultHistoryContext>) {
  const publicClient = usePublicClient();
  const chainId = useChainId();
  const queryClient = useQueryClient();

  const isLive = Boolean(
    vault?.isConfigured &&
      DEFAULT_HOOK_ADDRESS !== ZERO_ADDRESS &&
      publicClient
  );

  const token0Decimals = vault?.token0Decimals ?? 18;
  const token1Decimals = vault?.token1Decimals ?? 18;
  const fallbackSpotPrice = vault?.spotPrice ?? 1.0;
  const fallbackVaultValue = vault?.totalVaultValueUsd ?? 0;

  // Periodic clock tick so relative timestamps ("12s ago" -> "1m ago") stay fresh
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 10_000);
    return () => clearInterval(timer);
  }, []);

  const {
    data: liveEvents = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: [
      "rebalance-history",
      DEFAULT_HOOK_ADDRESS,
      chainId,
      token0Decimals,
      token1Decimals,
    ],
    enabled: isLive,
    refetchInterval: 3000,
    queryFn: async (): Promise<RebalanceEvent[]> => {
      if (!publicClient) return [];

      const logs = await publicClient.getContractEvents({
        address: DEFAULT_HOOK_ADDRESS,
        abi: RangeFitHookAbi,
        eventName: "Rebalanced",
        fromBlock: 0n,
        toBlock: "latest",
      } as any);

      if (!logs || logs.length === 0) {
        return [];
      }

      const decimalFactor = Math.pow(10, token0Decimals - token1Decimals);

      // Deduplicate block lookups for timestamp, valuation price, and vault value
      const uniqueBlocks = Array.from(
        new Set(logs.map((l: any) => l.blockNumber as bigint))
      );

      const blockMetadata = new Map<
        bigint,
        { timestamp?: number; spotPrice?: number; vaultValue?: number }
      >();

      await Promise.all(
        uniqueBlocks.map(async (blockNumber) => {
          const [blockResult, sqrtPriceResult, vaultValResult] = await Promise.allSettled([
            publicClient.getBlock({ blockNumber }),
            publicClient.readContract({
              address: DEFAULT_HOOK_ADDRESS,
              abi: RangeFitHookAbi,
              functionName: "getValuationSqrtPriceX96",
              blockNumber,
            } as any),
            publicClient.readContract({
              address: DEFAULT_HOOK_ADDRESS,
              abi: RangeFitHookAbi,
              functionName: "totalVaultValue",
              blockNumber,
            } as any),
          ]);

          const timestamp =
            blockResult.status === "fulfilled"
              ? Number(blockResult.value.timestamp)
              : undefined;

          const spotPrice =
            sqrtPriceResult.status === "fulfilled" && (sqrtPriceResult.value as bigint) > 0n
              ? sqrtPriceX96ToPrice(sqrtPriceResult.value as bigint, decimalFactor)
              : undefined;

          const vaultValue =
            vaultValResult.status === "fulfilled"
              ? Number(formatUnits(vaultValResult.value as bigint, token1Decimals))
              : undefined;

          blockMetadata.set(blockNumber, { timestamp, spotPrice, vaultValue });
        })
      );

      // Sort newest first (blockNumber desc, then logIndex desc)
      const sortedLogs = [...logs].sort((a: any, b: any) => {
        if (a.blockNumber !== b.blockNumber) {
          return Number(b.blockNumber - a.blockNumber);
        }
        return Number((b.logIndex ?? 0) - (a.logIndex ?? 0));
      });

      return sortedLogs.map((log: any): RebalanceEvent => {
        const args = log.args ?? {};
        const oldTickLower = Number(args.oldTickLower ?? 0);
        const oldTickUpper = Number(args.oldTickUpper ?? 0);
        const oldLiquidity = BigInt(args.oldLiquidity ?? 0n);
        const newTickLower = Number(args.newTickLower ?? 0);
        const newTickUpper = Number(args.newTickUpper ?? 0);
        const newLiquidity = BigInt(args.newLiquidity ?? 0n);
        const dustBps = Number(args.dustBps ?? 0n);

        const blockNum = log.blockNumber as bigint;
        const meta = blockMetadata.get(blockNum);
        const isInitialDeploy = oldLiquidity === 0n;
        const tvlAtBlock = meta?.vaultValue ?? fallbackVaultValue;
        // 10% inventory swap avoided * (0.30% pool fee + 0.10% slippage) = 0.04% of TVL
        const feesSavedUsd = tvlAtBlock * 0.0004;

        return {
          id: `${log.transactionHash ?? "tx"}-${log.logIndex ?? 0}`,
          blockNumber: Number(blockNum),
          timestamp: meta?.timestamp,
          timeAgo: formatTimeAgo(meta?.timestamp),
          transactionHash: log.transactionHash,
          oldTicks: [oldTickLower, oldTickUpper],
          newTicks: [newTickLower, newTickUpper],
          oldRange: [
            tickToPrice(oldTickLower, decimalFactor),
            tickToPrice(oldTickUpper, decimalFactor),
          ],
          newRange: [
            tickToPrice(newTickLower, decimalFactor),
            tickToPrice(newTickUpper, decimalFactor),
          ],
          oldLiquidity,
          newLiquidity,
          spotPrice: meta?.spotPrice ?? fallbackSpotPrice,
          dustBps,
          feesSavedUsd,
          isInitialDeploy,
          swapAvoided: true,
          swapFeePaid: 0,
          slippagePaid: 0,
          reason: isInitialDeploy ? "Initial Liquidity Deploy" : "Swapless Re-Range",
        };
      });
    },
  });

  // Subscribe to live Rebalanced events on-chain
  useWatchContractEvent({
    address: DEFAULT_HOOK_ADDRESS,
    abi: RangeFitHookAbi,
    eventName: "Rebalanced",
    enabled: isLive,
    onLogs() {
      queryClient.invalidateQueries({ queryKey: ["rebalance-history"] });
      vault?.refetch?.();
    },
  });

  const events: RebalanceEvent[] = isLive
    ? liveEvents.map((ev) => ({
        ...ev,
        timeAgo: formatTimeAgo(ev.timestamp, nowSec),
      }))
    : HISTORICAL_EVENTS;

  const totalSwapsAvoided = events.length;
  const totalFeesSavedUsd = events.reduce((acc, ev) => acc + ev.feesSavedUsd, 0);

  return {
    events,
    totalSwapsAvoided,
    totalFeesSavedUsd,
    isLive,
    isLoading: isLive && isLoading,
    refetch,
  };
}
