import React, { useState } from "react";
import { formatUnits } from "viem";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/lightswind/tabs";
import { Input } from "@/components/lightswind/input";
import { Slider } from "@/components/lightswind/slider";
import { VaultData } from "@/hooks/useRangeFitVault";
import { useDeposit } from "@/hooks/useDeposit";
import { useWithdraw } from "@/hooks/useWithdraw";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, AlertCircle } from "lucide-react";

interface DepositWithdrawProps {
  vault: VaultData;
}

export const DepositWithdraw: React.FC<DepositWithdrawProps> = ({ vault }) => {
  const [tab, setTab] = useState<string>("deposit");

  // Deposit Form State
  const [amount0, setAmount0] = useState<string>("10.0");
  const [amount1, setAmount1] = useState<string>((10.0 * vault.spotPrice).toFixed(2));

  // Withdraw Form State
  const [withdrawPercent, setWithdrawPercent] = useState<number>(50);

  const {
    handleDeposit,
    calculateEstimatedShares,
    status: depositStatus,
    errorMessage: depositError,
    reset: resetDeposit,
  } = useDeposit(
    vault.token0Address,
    vault.token1Address,
    vault.token0Decimals,
    vault.token1Decimals
  );

  const {
    handleWithdraw,
    calculatePreviewWithdraw,
    status: withdrawStatus,
    errorMessage: withdrawError,
    reset: resetWithdraw,
  } = useWithdraw();

  // Calculations for Deposit
  const parsed0 = parseFloat(amount0) || 0;
  const parsed1 = parseFloat(amount1) || 0;
  const totalDepositValToken1 = parsed0 * vault.spotPrice + parsed1;
  const estSharesMinted = calculateEstimatedShares(
    parsed0,
    parsed1,
    vault.spotPrice,
    vault.totalShares,
    vault.totalVaultValueUsd,
    vault.token1Decimals
  );
  const futureTotalVal = vault.totalVaultValueUsd + totalDepositValToken1;
  const estPoolSharePct = futureTotalVal > 0 ? (totalDepositValToken1 / futureTotalVal) * 100 : 0;

  const userSharesHuman = Number(formatUnits(vault.userShares, vault.token1Decimals));
  const totalSharesHuman = Number(formatUnits(vault.totalShares, vault.token1Decimals));
  const userOwnershipPct = totalSharesHuman > 0 ? (userSharesHuman / totalSharesHuman) * 100 : 0;

  // Calculations for Withdraw
  const sharesToBurn = (vault.userShares * BigInt(withdrawPercent)) / 100n;
  const { estToken0, estToken1 } = calculatePreviewWithdraw(
    sharesToBurn,
    vault.totalShares,
    vault.inv0,
    vault.inv1
  );
  const estWithdrawValToken1 = estToken0 * vault.spotPrice + estToken1;

  // Preset Ratio Handlers
  const setPresetRatio = (mode: "token0" | "balanced" | "token1") => {
    const base0 = 10.0;
    if (mode === "token0") {
      setAmount0(base0.toFixed(2));
      setAmount1("0");
    } else if (mode === "balanced") {
      setAmount0(base0.toFixed(2));
      setAmount1((base0 * vault.spotPrice).toFixed(2));
    } else {
      setAmount0("0");
      setAmount1((base0 * vault.spotPrice).toFixed(2));
    }
  };

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-1">
        <div>
          <h2 className="text-sm font-medium text-zinc-100">
            Vault Liquidity
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Deposit any ratio without swapping • Pro-rata exit
          </p>
        </div>
        <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
          Zero Swap Friction
        </span>
      </div>

      {/* Persistent User Position Bar */}
      <div className="rounded-lg border border-white/[0.08] bg-[#16171a] px-3.5 py-2.5 flex items-center justify-between text-xs">
        <div>
          <div className="text-[11px] text-zinc-400">Your Vault Shares</div>
          <div className="font-mono font-semibold text-zinc-100 tabular-nums mt-0.5">
            {userSharesHuman.toFixed(4)}{" "}
            <span className="text-[11px] font-normal text-zinc-400">
              ({userOwnershipPct.toFixed(2)}% pool)
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-zinc-400">Position Value</div>
          <div className="font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
            {vault.userValueUsd.toFixed(2)} {vault.token1Symbol}
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-4 bg-zinc-900 border border-white/[0.08] p-1 rounded-lg">
          <TabsTrigger value="deposit" className="text-xs font-medium py-1.5 rounded-md">
            <ArrowDownToLine className="h-3.5 w-3.5 mr-1.5" />
            Any-Ratio Deposit
          </TabsTrigger>
          <TabsTrigger value="withdraw" className="text-xs font-medium py-1.5 rounded-md">
            <ArrowUpFromLine className="h-3.5 w-3.5 mr-1.5" />
            Pro-Rata Withdraw
          </TabsTrigger>
        </TabsList>

        {/* ================= DEPOSIT TAB ================= */}
        <TabsContent value="deposit" className="space-y-4 pt-1">
          {/* Quick Presets */}
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">Ratio presets</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPresetRatio("token0")}
                className="h-6 px-2 text-[11px] font-mono rounded bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                100% {vault.token0Symbol}
              </button>
              <button
                type="button"
                onClick={() => setPresetRatio("balanced")}
                className="h-6 px-2 text-[11px] font-mono rounded bg-zinc-900 border border-white/[0.15] text-zinc-200 hover:text-white transition-colors"
              >
                50 / 50
              </button>
              <button
                type="button"
                onClick={() => setPresetRatio("token1")}
                className="h-6 px-2 text-[11px] font-mono rounded bg-zinc-900 border border-white/[0.08] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                100% {vault.token1Symbol}
              </button>
            </div>
          </div>

          {/* Token0 Input */}
          <div className="rounded-lg border border-white/[0.08] bg-[#16171a] p-3 space-y-1">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Token0 ({vault.token0Symbol})</span>
              <span className="font-mono text-[11px]">Decimals: {vault.token0Decimals}</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={amount0}
                onChange={(e) => setAmount0(e.target.value)}
                className="border-none bg-transparent text-xl font-mono tabular-nums font-semibold text-zinc-100 focus-visible:ring-0 p-0 h-auto"
                placeholder="0.0"
              />
              <span className="text-xs font-mono font-medium text-zinc-300 bg-zinc-800 border border-white/[0.08] px-2 py-0.5 rounded">
                {vault.token0Symbol}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              ≈ {(parsed0 * vault.spotPrice).toFixed(2)} {vault.token1Symbol}
            </div>
          </div>

          {/* Token1 Input */}
          <div className="rounded-lg border border-white/[0.08] bg-[#16171a] p-3 space-y-1">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Token1 ({vault.token1Symbol})</span>
              <span className="font-mono text-[11px]">Decimals: {vault.token1Decimals}</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={amount1}
                onChange={(e) => setAmount1(e.target.value)}
                className="border-none bg-transparent text-xl font-mono tabular-nums font-semibold text-zinc-100 focus-visible:ring-0 p-0 h-auto"
                placeholder="0.0"
              />
              <span className="text-xs font-mono font-medium text-zinc-300 bg-zinc-800 border border-white/[0.08] px-2 py-0.5 rounded">
                {vault.token1Symbol}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              ≈ {parsed1.toFixed(2)} {vault.token1Symbol}
            </div>
          </div>

          {/* Deposit Simulation Breakdown */}
          <div className="rounded-lg border border-white/[0.06] bg-[#141518] p-3 space-y-2 text-xs">
            <div className="text-zinc-400 font-medium">Deposit Preview</div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-zinc-400 font-mono text-[11px]">
              <div>Total Value:</div>
              <div className="text-right text-zinc-200 tabular-nums">
                {totalDepositValToken1.toFixed(2)} {vault.token1Symbol}
              </div>

              <div>Estimated Shares:</div>
              <div className="text-right text-zinc-200 tabular-nums">
                {estSharesMinted.toFixed(2)} shares
              </div>

              <div>Pool Ownership:</div>
              <div className="text-right text-zinc-200 tabular-nums">
                {estPoolSharePct.toFixed(2)}%
              </div>

              <div>Swap Friction:</div>
              <div className="text-right text-emerald-400 tabular-nums">
                0% (Zero Swap Drag)
              </div>
            </div>
          </div>

          {/* Error Message */}
          {depositError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{depositError}</span>
            </div>
          )}

          {/* Success Message */}
          {depositStatus === "success" && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Deposit confirmed! Tokens added to idle reserves.</span>
              </div>
              <button
                type="button"
                onClick={resetDeposit}
                className="text-[11px] font-mono text-emerald-400 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Submit Action */}
          <button
            type="button"
            disabled={depositStatus === "depositing" || depositStatus === "approving" || totalDepositValToken1 <= 0}
            onClick={async () => {
              await handleDeposit(amount0, amount1);
              vault.refetch();
            }}
            className="w-full h-10 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs tracking-wide transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
          >
            {depositStatus === "approving"
              ? "Approving Token Allowance..."
              : depositStatus === "depositing"
              ? "Confirming Deposit..."
              : `Deposit ${totalDepositValToken1.toFixed(2)} ${vault.token1Symbol} Value`}
          </button>
        </TabsContent>

        {/* ================= WITHDRAW TAB ================= */}
        <TabsContent value="withdraw" className="space-y-4 pt-1">
          {/* User Holdings */}
          <div className="rounded-lg border border-white/[0.08] bg-[#16171a] p-3 space-y-1">
            <div className="flex justify-between text-xs text-zinc-400">
              <span>Your Vault Shares</span>
              <span className="font-mono text-zinc-300">
                {userSharesHuman.toFixed(4)} Shares ({userOwnershipPct.toFixed(2)}%)
              </span>
            </div>
            <div className="text-xl font-mono tabular-nums font-semibold text-zinc-100">
              {vault.userValueUsd.toFixed(2)} <span className="text-xs text-zinc-500 font-normal">{vault.token1Symbol}</span>
            </div>
          </div>

          {/* Percentage Slider */}
          <div className="space-y-2.5 pt-1">
            <div className="flex justify-between items-center text-xs">
              <span className="text-zinc-400">Withdraw Percentage</span>
              <span className="font-mono text-sm font-semibold text-zinc-200">{withdrawPercent}%</span>
            </div>

            <Slider
              value={[withdrawPercent]}
              min={1}
              max={100}
              step={1}
              onValueChange={(vals) => setWithdrawPercent(vals[0])}
              className="w-full"
            />

            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setWithdrawPercent(pct)}
                  className={`h-7 text-xs font-mono rounded border transition-colors ${
                    withdrawPercent === pct
                      ? "bg-zinc-800 border-white/[0.2] text-zinc-100"
                      : "bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {pct === 100 ? "Max" : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Pro-Rata Assets Return Preview */}
          <div className="rounded-lg border border-white/[0.06] bg-[#141518] p-3 space-y-2 text-xs">
            <div className="text-zinc-400 font-medium">Pro-Rata Settlement</div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 text-zinc-400 font-mono text-[11px]">
              <div>{vault.token0Symbol} Returned:</div>
              <div className="text-right text-zinc-200 tabular-nums">
                {estToken0.toFixed(4)} {vault.token0Symbol}
              </div>

              <div>{vault.token1Symbol} Returned:</div>
              <div className="text-right text-zinc-200 tabular-nums">
                {estToken1.toFixed(2)} {vault.token1Symbol}
              </div>

              <div>Estimated Value:</div>
              <div className="text-right text-zinc-100 font-medium tabular-nums">
                {estWithdrawValToken1.toFixed(2)} {vault.token1Symbol}
              </div>
            </div>
          </div>

          {/* Error Message */}
          {withdrawError && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{withdrawError}</span>
            </div>
          )}

          {/* Success Message */}
          {withdrawStatus === "success" && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Withdrawal confirmed! Tokens returned to wallet.</span>
              </div>
              <button
                type="button"
                onClick={resetWithdraw}
                className="text-[11px] font-mono text-emerald-400 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Submit Action */}
          <button
            type="button"
            disabled={withdrawStatus === "withdrawing" || sharesToBurn <= 0n}
            onClick={async () => {
              await handleWithdraw(sharesToBurn);
              vault.refetch();
            }}
            className="w-full h-10 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs tracking-wide transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
          >
            {withdrawStatus === "withdrawing"
              ? "Burning Shares..."
              : `Withdraw ${withdrawPercent}% (${estWithdrawValToken1.toFixed(2)} ${vault.token1Symbol})`}
          </button>
        </TabsContent>
      </Tabs>
    </div>
  );
};
