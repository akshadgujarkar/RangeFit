import React from "react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/lightswind/table";
import { useRebalanceHistory } from "@/hooks/useRebalanceHistory";
import type { VaultData } from "@/hooks/useRangeFitVault";
import { shortenAddress } from "@/lib/utils";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";

interface ActivityFeedProps {
  vault?: VaultData;
}

function formatPriceValue(price: number, quoteSymbol?: string): string {
  const prefix = quoteSymbol === "USDC" ? "$" : "";
  if (price >= 100) {
    return `${prefix}${price.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${prefix}${price.toFixed(4)}`;
}

export const ActivityFeed: React.FC<ActivityFeedProps> = ({ vault }) => {
  const {
    events,
    totalSwapsAvoided,
    totalFeesSavedUsd,
    isLive,
    isLoading,
    refetch,
  } = useRebalanceHistory(vault);

  const quoteSymbol = vault?.token1Symbol ?? "USDC";
  const feePrefix = quoteSymbol === "USDC" ? "$" : "";
  const feeSuffix = quoteSymbol === "USDC" ? "" : ` ${quoteSymbol}`;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#111214] p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium text-zinc-100">
              Rebalance Activity Ledger
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 border border-white/[0.08] px-1.5 py-0.5 rounded">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive ? "bg-emerald-500 animate-pulse" : "bg-amber-400"
                }`}
              />
              {isLive ? "Live On-Chain Events" : "Offline Demo Events"}
            </span>
            {isLive && (
              <button
                type="button"
                onClick={() => refetch()}
                className="text-zinc-500 hover:text-zinc-200 transition-colors p-1 rounded"
                title="Refresh on-chain events"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Every rebalance mathematically solves for new bounds without selling inventory into the pool
          </p>
        </div>

        <div className="text-xs font-mono text-zinc-400">
          <span className="text-zinc-200 font-medium">{totalSwapsAvoided}</span> rebalance
          {totalSwapsAvoided === 1 ? "" : "s"} executed •{" "}
          <span className="text-emerald-400 font-medium">
            +{feePrefix}
            {totalFeesSavedUsd.toFixed(2)}
            {feeSuffix}
          </span>{" "}
          saved
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-white/[0.08] overflow-hidden">
        <Table noScroll className="w-full">
          <TableHeader>
            <TableRow className="border-b border-white/[0.08] bg-[#16171a] text-[11px] font-mono text-zinc-400">
              <TableHead className="py-2.5 px-3">BLOCK / TIME</TableHead>
              <TableHead className="py-2.5 px-3">OLD RANGE</TableHead>
              <TableHead className="py-2.5 px-3 text-center"></TableHead>
              <TableHead className="py-2.5 px-3">NEW RANGE</TableHead>
              <TableHead className="py-2.5 px-3">SPOT PRICE</TableHead>
              <TableHead className="py-2.5 px-3">RESIDUAL DUST</TableHead>
              <TableHead className="py-2.5 px-3 text-right">STATUS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && events.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-xs font-mono text-zinc-500">
                  Querying Rebalanced events from blockchain...
                </TableCell>
              </TableRow>
            ) : events.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-xs font-mono text-zinc-500">
                  No on-chain rebalance events found yet. Trigger a keeper cycle or call rebalance() to record one.
                </TableCell>
              </TableRow>
            ) : (
              events.map((ev) => (
                <TableRow
                  key={ev.id}
                  className="border-b border-white/[0.06] last:border-b-0 hover:bg-[#16171a]/60 transition-colors text-xs font-mono tabular-nums"
                >
                  {/* Block & Time */}
                  <TableCell className="py-3 px-3">
                    <div className="font-medium text-zinc-200">#{ev.blockNumber}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      {ev.timeAgo}
                      {ev.transactionHash ? ` • ${shortenAddress(ev.transactionHash)}` : ""}
                    </div>
                  </TableCell>

                  {/* Old Range */}
                  <TableCell className="py-3 px-3 text-zinc-400">
                    {ev.isInitialDeploy ? (
                      <>
                        <div className="text-zinc-500">Idle Reserves</div>
                        <div className="text-[10px] text-zinc-600 mt-0.5">Initial Deploy</div>
                      </>
                    ) : (
                      <>
                        <div>
                          {formatPriceValue(ev.oldRange[0], quoteSymbol)} -{" "}
                          {formatPriceValue(ev.oldRange[1], quoteSymbol)}
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          Ticks [{ev.oldTicks[0]}, {ev.oldTicks[1]}]
                        </div>
                      </>
                    )}
                  </TableCell>

                  {/* Arrow */}
                  <TableCell className="py-3 px-3 text-center text-zinc-600">
                    <ArrowRight className="h-3 w-3 inline" />
                  </TableCell>

                  {/* New Range */}
                  <TableCell className="py-3 px-3 font-medium text-zinc-200">
                    <div>
                      {formatPriceValue(ev.newRange[0], quoteSymbol)} -{" "}
                      {formatPriceValue(ev.newRange[1], quoteSymbol)}
                    </div>
                    <div className="text-[10px] font-normal text-zinc-500 mt-0.5">
                      Ticks [{ev.newTicks[0]}, {ev.newTicks[1]}]
                    </div>
                  </TableCell>

                  {/* Spot Price */}
                  <TableCell className="py-3 px-3 text-zinc-300">
                    <div>{formatPriceValue(ev.spotPrice, quoteSymbol)}</div>
                    {quoteSymbol !== "USDC" && (
                      <div className="text-[10px] text-zinc-500 mt-0.5">
                        {vault?.token1Symbol} / {vault?.token0Symbol}
                      </div>
                    )}
                  </TableCell>

                  {/* Residual Dust */}
                  <TableCell className="py-3 px-3 text-zinc-400">
                    <span className="text-zinc-200 font-medium">{(ev.dustBps / 100).toFixed(2)}%</span>
                    <span className="text-[10px] text-zinc-500 ml-1">dust</span>
                  </TableCell>

                  {/* Status Badge */}
                  <TableCell className="py-3 px-3 text-right">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>0 Swaps ($0 Fee)</span>
                    </span>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
