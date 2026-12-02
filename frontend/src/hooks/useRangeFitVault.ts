import { useAccount, useReadContracts } from "wagmi";
import { formatUnits, type Address } from "viem";
import { DEFAULT_HOOK_ADDRESS, DEFAULT_TOKEN0_ADDRESS, DEFAULT_TOKEN1_ADDRESS, RangeFitHookAbi, ERC20Abi } from "../config/contracts";

export interface VaultData {
  isConfigured: boolean;
  totalVaultValueUsd: number;
  totalShares: bigint;
  userShares: bigint;
  userValueUsd: number;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
  inv0: number;
  inv1: number;
  idle0: number;
  idle1: number;
  spotPrice: number;
  priceLower: number;
  priceUpper: number;
  rangeProgressPercent: number;
  rebalanceDue: boolean;
  feeSkewEnabled: boolean;
  baseFeePercent: number;
  token0FeePercent: number;
  token1FeePercent: number;
  inventoryRatioToken0: number;
  targetRatioPercent: number;
  token0Address: Address;
  token1Address: Address;
  token0Symbol: string;
  token1Symbol: string;
  token0Decimals: number;
  token1Decimals: number;
  refetch: () => void;
}

// Convert tick to price: 1.0001^tick
function tickToPrice(tick: number): number {
  return Math.pow(1.0001, tick);
}

export function useRangeFitVault(): VaultData {
  const { address } = useAccount();
  const hookAddress = DEFAULT_HOOK_ADDRESS;

  // Step 1: Read core hook parameters and poolKey
  const { data: hookData, refetch } = useReadContracts({
    contracts: [
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "poolConfigured" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "totalVaultValue" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "position" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "inventory" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "idle0" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "idle1" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "totalShares" },
      {
        address: hookAddress,
        abi: RangeFitHookAbi,
        functionName: "shares",
        args: [address || "0x0000000000000000000000000000000000000000"],
      },
      {
        address: hookAddress,
        abi: RangeFitHookAbi,
        functionName: "userValue",
        args: [address || "0x0000000000000000000000000000000000000000"],
      },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "emaSqrtPriceX96" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "rebalanceDue" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "feeSkewEnabled" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "baseFee" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "feeSensitivity" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "targetRatioBps" },
      { address: hookAddress, abi: RangeFitHookAbi, functionName: "poolKey" },
    ],
    query: {
      refetchInterval: 3000,
    },
  });

  const poolConfigured = hookData?.[0]?.result as boolean | undefined;
  const rawPoolKey = hookData?.[15]?.result as [Address, Address, number, number, Address] | undefined;

  const token0Address: Address = rawPoolKey?.[0] || DEFAULT_TOKEN0_ADDRESS;
  const token1Address: Address = rawPoolKey?.[1] || DEFAULT_TOKEN1_ADDRESS;

  // Step 2: Read decimals and symbols for both tokens dynamically
  const { data: tokenData } = useReadContracts({
    contracts: [
      { address: token0Address, abi: ERC20Abi, functionName: "decimals" },
      { address: token1Address, abi: ERC20Abi, functionName: "decimals" },
      { address: token0Address, abi: ERC20Abi, functionName: "symbol" },
      { address: token1Address, abi: ERC20Abi, functionName: "symbol" },
    ],
  });

  const token0Decimals = (tokenData?.[0]?.result as number) || 18;
  const token1Decimals = (tokenData?.[1]?.result as number) || (token1Address.toLowerCase() === DEFAULT_TOKEN1_ADDRESS.toLowerCase() ? 18 : 6);
  const token0Symbol = (tokenData?.[2]?.result as string) || "TKNA";
  const token1Symbol = (tokenData?.[3]?.result as string) || "TKNB";

  // If connected to a live contract that is configured
  if (poolConfigured) {
    const rawVaultVal = (hookData?.[1]?.result as bigint) || 0n;
    const rawPos = hookData?.[2]?.result as [number, number, bigint] | undefined;
    const rawInv = hookData?.[3]?.result as [bigint, bigint] | undefined;
    const rawIdle0 = (hookData?.[4]?.result as bigint) || 0n;
    const rawIdle1 = (hookData?.[5]?.result as bigint) || 0n;
    const rawTotalShares = (hookData?.[6]?.result as bigint) || 0n;
    const rawUserShares = (hookData?.[7]?.result as bigint) || 0n;
    const rawUserVal = (hookData?.[8]?.result as bigint) || 0n;
    const rawEmaSqrtPrice = (hookData?.[9]?.result as bigint) || 0n;
    const isRebalanceDue = (hookData?.[10]?.result as boolean) || false;
    const isFeeSkewEnabled = (hookData?.[11]?.result as boolean) || false;
    const rawBaseFee = Number((hookData?.[12]?.result as number) || 3000); // 3000 = 0.3%
    const rawSensitivity = Number((hookData?.[13]?.result as number) || 5);
    const rawTargetRatio = Number((hookData?.[14]?.result as number) || 5000);

    const tickLower = rawPos ? rawPos[0] : -120;
    const tickUpper = rawPos ? rawPos[1] : 120;
    const liquidity = rawPos ? rawPos[2] : 0n;

    const inv0 = Number(formatUnits(rawInv?.[0] || 0n, token0Decimals));
    const inv1 = Number(formatUnits(rawInv?.[1] || 0n, token1Decimals));
    const idle0 = Number(formatUnits(rawIdle0, token0Decimals));
    const idle1 = Number(formatUnits(rawIdle1, token1Decimals));

    // Calculate spot price from sqrtPriceX96: (sqrtPriceX96 / 2^96)^2 * 10^(decimals0 - decimals1)
    const decimalFactor = Math.pow(10, token0Decimals - token1Decimals);
    let spotPrice = 1.0;
    if (rawEmaSqrtPrice > 0n) {
      const q96 = BigInt(2) ** BigInt(96);
      const ratio = Number(rawEmaSqrtPrice) / Number(q96);
      spotPrice = ratio * ratio * decimalFactor;
    }

    const priceLower = tickToPrice(tickLower) * decimalFactor;
    const priceUpper = tickToPrice(tickUpper) * decimalFactor;

    const rangeProgressPercent = Math.max(
      0,
      Math.min(100, ((spotPrice - priceLower) / (priceUpper - priceLower)) * 100)
    );

    const val0Token1 = inv0 * spotPrice;
    const val1Token1 = inv1;
    const totalValToken1 = val0Token1 + val1Token1;
    const invRatio0 = totalValToken1 > 0 ? (val0Token1 / totalValToken1) * 100 : 50;

    const skewBps = ((invRatio0 - rawTargetRatio / 100) / 100) * 10000;
    const feeDelta = (skewBps * rawSensitivity) / 100;
    const baseFeePct = rawBaseFee / 10000; // e.g. 0.30%
    const token0FeePercent = Math.max(0.05, Math.min(1.0, (rawBaseFee + feeDelta) / 10000));
    const token1FeePercent = Math.max(0.05, Math.min(1.0, (rawBaseFee - feeDelta) / 10000));

    return {
      isConfigured: true,
      totalVaultValueUsd: Number(formatUnits(rawVaultVal, token1Decimals)),
      totalShares: rawTotalShares,
      userShares: rawUserShares,
      userValueUsd: Number(formatUnits(rawUserVal, token1Decimals)),
      tickLower,
      tickUpper,
      liquidity,
      inv0,
      inv1,
      idle0,
      idle1,
      spotPrice,
      priceLower,
      priceUpper,
      rangeProgressPercent,
      rebalanceDue: isRebalanceDue,
      feeSkewEnabled: isFeeSkewEnabled,
      baseFeePercent: baseFeePct,
      token0FeePercent,
      token1FeePercent,
      inventoryRatioToken0: invRatio0,
      targetRatioPercent: rawTargetRatio / 100,
      token0Address,
      token1Address,
      token0Symbol,
      token1Symbol,
      token0Decimals,
      token1Decimals,
      refetch,
    };
  }

  // Fallback demo state mirroring verified Milestone 8 simulation & keeper testnet data
  // Spot ETH: $2,540, Range: [$2,480, $2,600], $425,000 TVL, 54% ETH / 46% USDC
  const spotPrice = 2540.25;
  const priceLower = 2480.0;
  const priceUpper = 2600.0;
  const rangeProgressPercent = ((spotPrice - priceLower) / (priceUpper - priceLower)) * 100;

  return {
    isConfigured: false,
    totalVaultValueUsd: 428750.0,
    totalShares: 428750000000n,
    userShares: 12500000000n,
    userValueUsd: 12500.0,
    tickLower: -240,
    tickUpper: 240,
    liquidity: 185000000000000000000n,
    inv0: 91.25,
    inv1: 196975.0,
    idle0: 0.12,
    idle1: 250.0,
    spotPrice,
    priceLower,
    priceUpper,
    rangeProgressPercent,
    rebalanceDue: false,
    feeSkewEnabled: true,
    baseFeePercent: 0.3,
    token0FeePercent: 0.34,
    token1FeePercent: 0.26,
    inventoryRatioToken0: 54.1,
    targetRatioPercent: 50.0,
    token0Address: DEFAULT_TOKEN0_ADDRESS,
    token1Address: DEFAULT_TOKEN1_ADDRESS,
    token0Symbol: "WETH",
    token1Symbol: "USDC",
    token0Decimals: 18,
    token1Decimals: 6,
    refetch,
  };
}
