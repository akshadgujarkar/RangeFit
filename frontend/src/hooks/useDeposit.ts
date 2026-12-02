import { useState } from "react";
import { useAccount, useWriteContract, usePublicClient } from "wagmi";
import { formatUnits, parseUnits, maxUint256, type Address } from "viem";
import { DEFAULT_HOOK_ADDRESS, RangeFitHookAbi, ERC20Abi } from "../config/contracts";

export function useDeposit(
  token0Address?: Address,
  token1Address?: Address,
  token0Decimals = 18,
  token1Decimals = 18
) {
  const { address, isConnected } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();

  const [status, setStatus] = useState<
    "idle" | "approving" | "depositing" | "success" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const calculateEstimatedShares = (
    amount0: number,
    amount1: number,
    spotPrice: number,
    totalShares: bigint,
    totalVaultValue: number,
    token1Decimals: number = 18
  ): number => {
    if (amount0 <= 0 && amount1 <= 0) return 0;
    const depositValToken1 = amount0 * spotPrice + amount1;
    if (totalVaultValue <= 0 || totalShares === 0n) return depositValToken1;
    const totalSharesHuman = Number(formatUnits(totalShares, token1Decimals));
    const ratio = totalSharesHuman / totalVaultValue;
    return depositValToken1 * (ratio > 0 ? ratio : 1);
  };

  const handleDeposit = async (
    amount0Str: string,
    amount1Str: string,
    slippagePercent: number = 0.5
  ) => {
    const a0 = parseFloat(amount0Str) || 0;
    const a1 = parseFloat(amount1Str) || 0;

    if (a0 <= 0 && a1 <= 0) {
      setErrorMessage("Please enter an amount of Token0 or Token1.");
      return;
    }

    try {
      setErrorMessage(null);

      if (!isConnected || DEFAULT_HOOK_ADDRESS === "0x0000000000000000000000000000000000000000" || !publicClient || !address) {
        // Simulated execution for interactive demo mode
        setStatus("depositing");
        await new Promise((resolve) => setTimeout(resolve, 1200));
        setTxHash("0x" + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(""));
        setStatus("success");
        return;
      }

      const parsed0 = parseUnits(amount0Str || "0", token0Decimals);
      const parsed1 = parseUnits(amount1Str || "0", token1Decimals);
      const minShares = 0n;

      // 1. Check & execute approvals if necessary
      if (token0Address && parsed0 > 0n) {
        const allowance0 = (await publicClient.readContract({
          address: token0Address,
          abi: ERC20Abi,
          functionName: "allowance",
          args: [address, DEFAULT_HOOK_ADDRESS],
        } as any)) as bigint;

        if (allowance0 < parsed0) {
          setStatus("approving");
          const approveHash0 = await writeContractAsync({
            address: token0Address,
            abi: ERC20Abi,
            functionName: "approve",
            args: [DEFAULT_HOOK_ADDRESS, maxUint256],
          } as any);
          await publicClient.waitForTransactionReceipt({ hash: approveHash0 });
        }
      }

      if (token1Address && parsed1 > 0n) {
        const allowance1 = (await publicClient.readContract({
          address: token1Address,
          abi: ERC20Abi,
          functionName: "allowance",
          args: [address, DEFAULT_HOOK_ADDRESS],
        } as any)) as bigint;

        if (allowance1 < parsed1) {
          setStatus("approving");
          const approveHash1 = await writeContractAsync({
            address: token1Address,
            abi: ERC20Abi,
            functionName: "approve",
            args: [DEFAULT_HOOK_ADDRESS, maxUint256],
          } as any);
          await publicClient.waitForTransactionReceipt({ hash: approveHash1 });
        }
      }

      // 2. Execute deposit
      setStatus("depositing");
      const hash = await writeContractAsync({
        address: DEFAULT_HOOK_ADDRESS,
        abi: RangeFitHookAbi,
        functionName: "deposit",
        args: [parsed0, parsed1, minShares],
      } as any);

      await publicClient.waitForTransactionReceipt({ hash });
      setTxHash(hash);
      setStatus("success");
    } catch (err: any) {
      console.error("Deposit error:", err);
      setErrorMessage(err?.shortMessage || err?.message || "Transaction failed");
      setStatus("error");
    }
  };

  const reset = () => {
    setStatus("idle");
    setErrorMessage(null);
    setTxHash(null);
  };

  return {
    handleDeposit,
    calculateEstimatedShares,
    status,
    errorMessage,
    txHash,
    reset,
  };
}
