# 🎯 RangeFit

**Swapless Concentrated Liquidity Re-Ranging & Dynamic Fee Skew on Uniswap v4**

RangeFit is a Uniswap v4 **Hook-as-LP** vault that re-ranges concentrated liquidity positions **without executing token swaps**. Instead of trading assets to force inventory into an arbitrary symmetric interval, RangeFit analytically solves in fixed-point Q96 arithmetic for the asymmetric bounds $[u, v]$ that fit existing inventory at spot price—eliminating swap fees, slippage, and rebalancing MEV while turning inventory skew into dynamic swap fee yield.



## 🎥 Demo & Presentation

| Resource | Link |
|---|---|
| 📹 **Demo Video** | [Watch on YouTube](https://youtu.be/6zlt6CzCuyY?si=yjNRN6OZUN_qVHDt) |
| 📊 **Presentation Slides** | [View on Google Slides](https://docs.google.com/presentation/d/1Y1AJu5XIi4GDHoPxa6XdgzHjW-LjGlm9/edit?usp=sharing&ouid=117542859401079333379&rtpof=true&sd=true) |
---

## 🤝 Partner Integrations

No partner integrations. RangeFit is built from scratch using **Uniswap v4** (`v4-core`, `v4-periphery`), **OpenZeppelin**, **Solmate**, **Foundry**, **Viem / Wagmi**, **React**, and **Python**.

---

## 💡 Why RangeFit? — Original Innovation

Traditional Automated Liquidity Managers (ALMs) rebalance by **swapping** excess tokens to fit fixed symmetric ticks—buying high, selling low, and burning up to 44%–78% of capital in volatile regimes. RangeFit flips the equation: **keep the inventory fixed, solve the range to fit it.**

| What's Novel | How It Works | Where in Code |
| :--- | :--- | :--- |
| 🔁 **Swapless Inventory Fitting** | Closed-form analytical solver derives the exact upper bound $v = \frac{s \cdot X}{X - Y / (s - u)}$ and liquidity $L$ from current $(X, Y)$ inventory with zero swaps executed during `rebalance()`. | [`RangeFitHook.sol`](src/RangeFitHook.sol) → [`RangeMath.sol`](src/libraries/RangeMath.sol) |
| ⚡ **Directional Dynamic Fee Skew** | In `_beforeSwap`, swaps that worsen vault inventory imbalance pay a surcharge (`baseFee + Δ`), while swaps that restore 50/50 balance receive a fee discount (`baseFee - Δ`) via `OVERRIDE_FEE_FLAG`. | [`FeeSkew.sol`](src/libraries/FeeSkew.sol) → [`RangeFitHook.sol`](src/RangeFitHook.sol) |
| 💧 **Any-Ratio Vault Deposits** | LPs deposit single-sided `token0`, single-sided `token1`, or any arbitrary ratio directly into idle reserves with zero entry swap friction; shares price at smoothed EMA with 1,000 dead shares burned on genesis. | [`RangeFitHook.sol`](src/RangeFitHook.sol) |
| 🛡️ **Continuous EMA Flash-Loan Defense** | `_afterSwap` maintains an exponential moving average $\text{EMA}_{\text{new}}$; `rebalance()` reverts with `PriceDeviationTooHigh` if spot diverges from EMA beyond `maxDeviationBps`. | [`Guards.sol`](src/libraries/Guards.sol) |
| 🤖 **Bounded-Edge & Idle-Absorption Keeper** | Off-chain TypeScript keeper monitors out-of-range ticks, bounded `targetWidthTicks` edge thresholds (preventing wide asymmetric loops), and $\ge 5\%$ idle deposits with same-range no-op protection. | [`decisionEngine.ts`](keeper/src/services/decisionEngine.ts) · [`keeperService.ts`](keeper/src/services/keeperService.ts) · [`solverService.ts`](keeper/src/services/solverService.ts) |

---

## ⚡ What We Built — Complete Stack

5 Solidity contracts/libraries + TypeScript off-chain keeper + live React/Wagmi dashboard + 2,000-path Monte Carlo simulator.

| Layer | Components | Key Technical Detail |
| :--- | :--- | :--- |
| 🪝 **v4 Hook Engine** | `RangeFitHook.sol` (895 lines), `IRangeFit.sol` (279 lines) | Unified vault + hook using `BEFORE_SWAP`, `AFTER_SWAP`, and `BEFORE_ADD_LIQUIDITY` flags (`OVERRIDE_FEE_FLAG` + `DYNAMIC_FEE_FLAG`) |
| 📐 **Q96 Math & Guards** | `RangeMath.sol` (430 lines), `Guards.sol` (98 lines), `FeeSkew.sol` (83 lines) | `FullMath` Q96 fixed-point closed-form solver, 1-wei round-up safety clamp, EMA deviation checks, and bounded directional fee math |
| 🤖 **Off-Chain Keeper** | `keeperService.ts` (378 lines), `decisionEngine.ts` (206 lines), `solverService.ts` (82 lines), `rangeMath.ts` (272 lines) | Viem-powered polling service with `eth_call` pre-flight simulation, `IDLE_THRESHOLD_BPS` sweeping, bounded edge checks, and same-range loop prevention |
| 💻 **Full-Stack Frontend** | React + Vite + Wagmi + Viem + Lightswind UI + Tailwind | Real-time vault KPIs, active vs. idle breakdown, concentrated tick range visualizer, directional fee skew gauge, any-ratio deposit/withdraw portal, and live on-chain `Rebalanced` activity ledger |
| 📊 **Monte Carlo Simulator** | `sim/` Python engine (`math_core.py`, `pool.py`, 4 strategy models) | 2,000 independent 30-day hourly paths (720 steps/path) across 5 market regimes comparing Baseline Swap ALM, Passive Wide, RangeFit Core, and RangeFit + Fee Skew |
| ✅ **Verification Suites** | 6 Foundry test files · 3 Vitest suites · 1 Pytest suite | **68** Foundry tests (incl. 256+ run fuzz invariants), **21** Keeper unit & Anvil E2E tests, **5** Python solver/environment tests |

---

## 📖 Table of Contents

[Executive Summary](#-executive-summary) • [The Problem & Solution](#-the-problem--the-rangefit-solution) • [Mathematical Formulation](#-mathematical-formulation) • [System Architecture](#%EF%B8%8F-system-architecture) • [Core Modules](#-core-components--modules) • [Benchmark Results](#-empirical-benchmark-results) • [Repo Structure](#-repository-structure) • [Quickstart](#-getting-started--local-development) • [Rebalance Lifecycle](#-how-the-swapless-rebalance-lifecycle-works) • [Security & Invariants](#%EF%B8%8F-security-guards--verified-invariants) • [License](#-license)

---

## 🧭 Executive Summary

Concentrated liquidity on Uniswap v3/v4 boosts capital efficiency by orders of magnitude, but active LPs suffer severe **Loss-Versus-Rebalancing (LVR)** and **rebalancing bleed**: every time price exits a narrow range, traditional vault managers force a token swap into the pool at the worst moment—paying swap fees, suffering price impact, and leaking alpha to MEV arbitrageurs.

**RangeFit** removes rebalancing swaps from the critical path entirely. By unifying vault accounting and Uniswap v4 hook lifecycle callbacks into a single non-custodial contract (`RangeFitHook`), the protocol continuously fits liquidity boundaries to the vault's exact on-hand token ratio, retains discrete rounding dust for automatic redeployment, compounds accrued LP fees, and uses **directional swap fee skew** so external traders are economically incentivized to rebalance vault inventory for profit.

---

## ⚡ The Problem & The RangeFit Solution

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ 😬 Traditional Concentrated Liquidity ALMs (The Problem)                               │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ Price Exits Range  ───► ALM Swaps 50% of Excess Token ───► Pays Pool Fee + Slippage    │
│ Volatile Markets   ───► Buy High / Sell Low Churn     ───► -44% to -78% Net PnL Bleed  │
│ External Deposits  ───► Must Deposit Exact Ratio      ───► Forced Entry Swap Friction  │
└────────────────────────────────────────────────────────────────────────────────────────┘
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ ✅ RangeFit on Uniswap v4 (The Solution)                                               │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ Any-Ratio Deposit  ───► Held in Idle Reserves (0 Swaps) ──► Fair EMA-Valued Shares     │
│ RangeFit Solver    ───► Fits Bounds [u, v] to (X, Y)    ──► $0 Swap Cost & $0 Slippage │
│ Directional Skew   ───► +Fee on Toxic / -Fee on Restore ──► Arbitrageurs Rebalance Pool│
└────────────────────────────────────────────────────────────────────────────────────────┘
```

| Challenge in Traditional ALMs | How RangeFit Solves It |
| :--- | :--- |
| 💸 **Rebalancing Swap Bleed** | Analytically solves asymmetric tick bounds $[u, v]$ around spot $s$ to consume $(X, Y)$ directly via `RangeMath.solveRange` with **zero swaps**. |
| 🥪 **Flash-Loan Share & Rebalance Exploits** | Prices deposits at continuous `_afterSwap` EMA, burns 1,000 `DEAD_SHARES` at genesis, and reverts spot/EMA spikes exceeding `maxDeviationBps`. |
| ⚖️ **Asymmetric Inventory Drift** | `_beforeSwap` applies directional fee overrides (`minFee` to `maxFee`), making restoring arbitrage trades cheaper than skew-worsening trades. |
| 🔄 **Mercenary / External Pool Interference** | `beforeAddLiquidity` restricts pool LP minting exclusively to `RangeFitHook` (`sender == address(this)`), preserving clean vault accounting. |

---

## 📐 Mathematical Formulation

Given current pool spot square-root price $s = \sqrt{P}$, available token0 inventory $X$, available token1 inventory $Y$, and chosen lower bound $u = \sqrt{p_a}$ (aligned to `tickSpacing`):

$$X = L \left( \frac{v - s}{s \cdot v} \right), \quad Y = L (s - u)$$

Eliminating $L$ yields the closed-form solution implemented in [`RangeMath.sol`](src/libraries/RangeMath.sol) using Q96 fixed-point `FullMath`:

$$L = \frac{Y \cdot Q96}{s - u}, \qquad v = \frac{L \cdot Q96 \cdot s}{L \cdot Q96 - X \cdot s}$$

### Feasibility Conditions
A swapless in-range position straddling spot price $s$ exists if and only if:
1. $X > 0$ and $Y > 0$
2. `MIN_SQRT_PRICE` ≤ $u < s$
3. $L \cdot Q96 > X \cdot s$ and $v$ ≤ `MAX_SQRT_PRICE`

---

## 🏛️ System Architecture

```
========================================================================================================================
                                               RANGEFIT SYSTEM ARCHITECTURE
========================================================================================================================

  [ USERS & LPs ]                                [ KEEPERS / BOTS ]                           [ SWAPPERS / TRADERS ]
   • Any-ratio token deposits                     • Bounded-edge & idle monitor                • Standard v4 swap orders
   • Fair share minting (EMA price)               • Solves lowest-dust range                   • Pays directional dynamic fee
   • In-range pro-rata withdrawals                • Triggers rebalance()                       • Arbitrage restores balance
          │                                              │                                              │
          │ deposit() / withdraw()                       │ rebalance(params)                            │ swap()
          ▼                                              ▼                                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                                     RANGEFIT HOOK                                                    │
│                                           (Unified Vault + Uniswap v4 Hook)                                          │
│                                                                                                                      │
│  ┌───────────────────────────┐  ┌───────────────────────────┐  ┌───────────────────────────┐  ┌────────────────────┐ │
│  │   VAULT & ACCOUNTING      │  │   RANGEMATH SOLVER        │  │   SECURITY & GUARDS       │  │ DIRECTIONAL FEE    │ │
│  │   (Vault Reserves)        │  │   (Closed-Form Engine)    │  │   (Manipulation Defense)  │  │ (Dynamic Skew)     │ │
│  ├───────────────────────────┤  ├───────────────────────────┤  ├───────────────────────────┤  ├────────────────────┤ │
│  │ • Unallocated idle0/idle1 │  │ • Analytical solver:      │  │ • Continuous EMA in       │  │ • Computes skew:   │ │
│  │ • Pro-rata shares priced  │  │   v = L·Q96·s/(L·Q96-X·s) │  │   _afterSwap callback     │  │   (val0/total)-50% │ │
│  │   at smoothed EMA price   │  │ • Spacing tick alignment  │  │ • Deviation check guard   │  │ • beforeSwap fee   │ │
│  │ • Anti-inflation 1,000    │  │ • Minimal dust search     │  │   (maxDeviationBps)       │  │   Worsen: base + k │ │
│  │   dead shares defense     │  │ • 1-wei round-up overdraw │  │ • Rebalance cooldown      │  │   Restore: base - k│ │
│  │ • Non-custodial pro-rata  │  │   safety clamp loop       │  │ • Keeper-only allowlist   │  │ • Bounded in       │ │
│  │   withdrawals anytime     │  │ • Exact Q96 fixed-point   │  │ • Range width [min, max]  │  │   [minFee, maxFee] │ │
│  │ • Dust reinvestment       │  │   FullMath arithmetic     │  │ • rebalanceDue flag       │  │ • OVERRIDE_FEE_FLAG│ │
│  └───────────────────────────┘  └───────────────────────────┘  └───────────────────────────┘  └────────────────────┘ │
│                                                │                                                         ▲           │
└────────────────────────────────────────────────┼─────────────────────────────────────────────────────────┼───────────┘
                                                 │                                                         │
                                                 │ 1. unlock(REBALANCE)                                    │ 2. beforeSwap /
                                                 │    unlockCallback:                                      │    afterSwap
                                                 │    - Remove Old Liquidity (-L)                          │    callbacks
                                                 │    - Collect Principal & LP Fees                        │
                                                 │    - Deploy New Liquidity (+L')                         │
                                                 │    - Settle Net Deltas                                  │
                                                 ▼                                                         │
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────┴───────────┐
│                                               UNISWAP v4 POOLMANAGER                                                 │
│                                                                                                                      │
│   • Flash Accounting Singleton (EIP-1153 Transient Storage)                                                          │
│   • Dynamic Fee Pool (LPFeeLibrary.DYNAMIC_FEE_FLAG)                                                                 │
│   • Hook Permissions Enforcement:                                                                                    │
│       - beforeAddLiquidity: Restricts liquidity deployment to RangeFitHook only (Hook-as-LP)                         │
│       - beforeSwap: Queries dynamic directional fee override                                                         │
│       - afterSwap: Updates continuous EMA & flags rebalanceDue near boundaries                                       │
│   • Concentrated Liquidity Positions & Net Balance Delta Settlement                                                  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🧩 Core Components & Modules

### 🪝 `RangeFitHook.sol` & `IRangeFit.sol` — Unified Hook & Vault
- `deposit(amount0, amount1, minShares)` — Accepts any token ratio into `idle0`/`idle1` and mints pro-rata shares valued at `getValuationSqrtPriceX96()`.
- `withdraw(sharesToBurn, minAmount0, minAmount1)` — Burns shares and returns pro-rata slices of both `idle` reserves and active `PoolManager` liquidity inside `unlockCallback`.
- `rebalance(params)` — Atomically unwinds old liquidity, combines principal + accrued LP fees + `idle0`/`idle1`, validates feasibility, guards, and width bounds, deploys new asymmetric liquidity, settles net deltas, and resets `rebalanceDue = false`.
- `previewDeposit`, `previewWithdraw`, `previewRebalance` — Exact on-chain view previews.

### 📐 `RangeMath.sol` — Fixed-Point Analytical Engine
Pure integer & Q96 library (`solveRange`, `isFeasible`, `floorTick` / `ceilTick` / `roundTick`, `computeRangeUsageAndDust`, `getAmountsForLiquidity`, `valueInToken1`) guaranteeing zero floating-point arithmetic on-chain.

### 🛡️ `Guards.sol` & `FeeSkew.sol` — Risk Defense & Dynamic Fees
- **EMA & Deviation Guard:** Updates smoothed `emaSqrtPriceX96` after every swap (`emaAlphaBps = 1000` = 10% default) and blocks rebalances if spot deviates beyond `maxDeviationBps` (`1000` bps = 10%).
- **Directional Fee Skew:** Computes `skewBps = ((val0 * 10000) / totalVal) - targetRatioBps` and overrides the dynamic swap fee (`baseFee = 3000`, `minFee = 500`, `maxFee = 10000`) via `LPFeeLibrary.OVERRIDE_FEE_FLAG`.

### 🤖 `keeper/` — Autonomous Off-Chain Rebalance Service
- **Decision Engine (`decisionEngine.ts`):** Evaluates allowlist, cooldown, EMA deviation, initial deployment (`L == 0`), out-of-range ticks, **target-width-bounded** 20% edge proximity (`min(width * pct, targetWidthTicks * pct)`), and idle reserve absorption (`IDLE_THRESHOLD_BPS = 500`).
- **Solver & Execution (`solverService.ts`, `keeperService.ts`):** Searches neighboring `tickSpacing` bounds for minimal residual dust, enforces a same-range no-op guard (`isSameRange` skipped unless sweeping idle or clearing `rebalanceDue`), simulates via `eth_call`, and submits `rebalance()`.

### 💻 `frontend/` — Real-Time Web3 Dashboard
| Component | Purpose |
| :--- | :--- |
| `ProtocolStats.tsx` | Live TVL with **Active vs. Idle Reserves** breakdown, swapless rebalance counter, capital preserved, and vault state (`Active In-Range` / `Rebalance Standby` / `Idle Sweep Pending`) |
| `RangeVisualizer.tsx` | Real-time `[p_a, p_b]` concentrated range span, tick bounds, spot needle, and 20% boundary trigger zones |
| `FeeSkewGauge.tsx` | Inventory skew bar (`token0` vs `token1`) and live directional `beforeSwap` buy/sell fee overrides |
| `DepositWithdraw.tsx` | Persistent **Your Vault Shares & Position Value** bar, 100% single-sided or 50/50 presets, ERC-20 allowance checks, and pro-rata withdrawal slider |
| `ActivityFeed.tsx` | Live on-chain `Rebalanced` event ledger via Viem/Wagmi with per-block historical prices, tick bounds, residual dust, and tx hashes |

---

## 📊 Empirical Benchmark Results

Evaluated in `sim/` across **2,000 independent 30-day Monte Carlo paths** (720 hourly steps/path, \$500,000 initial capital at \$2,500/ETH, 5 bps pool tier, 5 market regimes):

| Market Regime | Strategy | Net PnL vs. Hold (%) | Swap Costs Paid (USD) | Rebalances / Month |
| :--- | :--- | :---: | :---: | :---: |
| **GBM Low Vol** *(30%)* | Baseline Swap ALM<br>**RangeFit + Fee Skew** | -44.27%<br>**+0.56%** | \$180,975<br>**\$0** | 83.0<br>13.0 |
| **Mean-Reverting** *(Sideways)* | Baseline Swap ALM<br>**RangeFit (Core)** | -65.15%<br>**-0.50%** | \$228,592<br>**\$0** | 126.0<br>8.0 |
| **Trending Bull** *(+50% Drift)* | Baseline Swap ALM<br>**RangeFit + Fee Skew** | -61.27%<br>**-0.68%** | \$223,693<br>**\$0** | 118.0<br>9.0 |
| **Jump Diffusion** *(Flash Crashes)* | Baseline Swap ALM<br>**RangeFit + Fee Skew** | -66.17%<br>**-1.82%** | \$219,024<br>**\$0** | 126.0<br>9.0 |
| **GBM High Vol** *(80%)* | Baseline Swap ALM<br>**RangeFit + Fee Skew** | -78.65%<br>**-2.06%** | \$221,537<br>**\$0** | 153.0<br>6.0 |

> **Key Takeaway:** Traditional swap-based ALMs burned **\$180,975 – \$228,592** per month in swap fees and quadratic slippage. **RangeFit** paid **\$0** in swap fees and slippage—preserving **+44% to +76% more portfolio value** across every tested regime, while Dynamic Fee Skew boosted gross fee accrual by **+20.7% to +55.9%**. *(Charts available in `sim/results/figures/`.)*

---

## 📂 Repository Structure

```
RangeFit/
├── src/                                  # Smart Contracts (Solidity 0.8.30, Cancun, via_ir)
│   ├── RangeFitHook.sol                  # 🪝 Unified Uniswap v4 Hook + Vault (895 lines)
│   ├── interfaces/
│   │   └── IRangeFit.sol                 # 📑 Structs, errors, events, external interface
│   └── libraries/
│       ├── RangeMath.sol                 # 📐 Closed-form Q96 solver & dust arithmetic
│       ├── Guards.sol                    # 🛡️ EMA smoothing, deviation & width guards
│       └── FeeSkew.sol                   # ⚡ Inventory skew & directional swap fee math
├── script/                               # Foundry Deployment & Trigger Scripts
│   ├── SetupLocalAnvil.s.sol             # 🚀 Deploys PoolManager, tokens, Hook, initial LP & swap
│   ├── SimulateTriggers.s.sol            # 🎯 Swaps price into bounded 20% edge triggers
│   ├── 00_DeployHook.s.sol               # CREATE2 hook deployment script
│   ├── 01_CreatePoolAndAddLiquidity.s.sol
│   ├── 02_AddLiquidity.s.sol
│   └── 03_Swap.s.sol
├── test/                                 # Foundry Test Suite (68 tests across 7 suites)
│   ├── RangeMath.t.sol                   # Closed-form & fuzz tests (256+ runs)
│   ├── RangeFitHook.t.sol                # Hook flags, pool init, access gating
│   ├── RangeFitVault.t.sol               # Any-ratio deposits, dead shares, inflation defense
│   ├── RangeFitRebalance.t.sol           # Swapless rebalance, zero-swap & delta invariants
│   ├── RangeFitGuards.t.sol              # EMA, cooldown, deviation, keeper allowlist
│   └── RangeFitFeeSkew.t.sol             # Directional fee overrides & bounds
├── keeper/                               # Off-Chain TypeScript Keeper (Viem + Vitest)
│   ├── src/
│   │   ├── index.ts                      # CLI entrypoint (--dry-run, --once)
│   │   ├── config/config.ts              # Env & threshold configuration
│   │   ├── math/                         # Exact BigInt Q96 math parity with Solidity
│   │   └── services/                     # decisionEngine, solverService, keeperService
│   └── test/                             # 21 tests (unit + live Anvil E2E rebalance)
├── frontend/                             # React + Vite + Wagmi + Lightswind UI
│   ├── src/
│   │   ├── components/dashboard/         # ProtocolStats, RangeVisualizer, FeeSkewGauge, DepositWithdraw, ActivityFeed
│   │   ├── hooks/                        # useRangeFitVault, useDeposit, useWithdraw, useRebalanceHistory
│   │   └── config/                       # contracts.ts & wagmi.ts (Anvil 31337 / Unichain Sepolia)
│   └── package.json
├── sim/                                  # Monte Carlo Python Simulation & Benchmarks
│   ├── models/                           # math_core.py, pool.py, price_paths.py
│   ├── strategies/                       # Baseline ALM, Passive Wide, RangeFit Core & Fee Skew
│   ├── analytics/                        # Metrics & matplotlib charts
│   ├── runner.py                         # Executes 2,000-path benchmark
│   └── test_sim.py                       # 5 Pytest validation tests
└── foundry.toml                          # Foundry configuration
```

---

## 🚀 Getting Started & Local Development

### 1️⃣ Prerequisites

| Tool | Requirement |
| :--- | :--- |
| 🛠️ [Foundry](https://book.getfoundry.sh/getting-started/installation) | `forge`, `cast`, `anvil` (Solidity `0.8.30`, Cancun EVM) |
| 🟢 [Node.js](https://nodejs.org/) | `v18+` with `npm` (for Keeper & Frontend) |
| 🐍 [Python](https://www.python.org/) *(optional)* | `3.10+` with `numpy`, `pandas`, `matplotlib`, `pytest` (for `sim/`) |

### 2️⃣ Installation

```bash
# Clone the repository
git clone https://github.com/akshadgujarkar/RangeFit.git
cd RangeFit

# Install Foundry dependencies & build contracts
forge install
forge build
```

### 3️⃣ Running the Test Suites

```bash
# 1. Solidity Contracts & Invariants (68 tests)
forge test -vv

# 2. Off-Chain Keeper Unit + Anvil E2E Integration (21 tests)
cd keeper
npm install
npm test

# 3. Python Simulation Math & Strategy Tests (5 tests)
cd ..
pytest sim/test_sim.py
```

### 4️⃣ End-to-End Local Walkthrough (Anvil)

Run the entire protocol locally—Contracts, Autonomous Keeper, Trigger Simulation, and Frontend UI:

1. **Start Anvil Local Node**
   ```bash
   anvil
   ```

2. **Deploy Contracts, Pool & Initial Position**
   ```bash
   forge script script/SetupLocalAnvil.s.sol --rpc-url http://127.0.0.1:8545 --broadcast -vv
   ```
   Copy the logged `POOL_MANAGER`, `HOOK_ADDRESS`, `TOKEN0`, and `TOKEN1` into `keeper/.env` and `frontend/.env` (`VITE_HOOK_ADDRESS`, `VITE_TOKEN0_ADDRESS`, `VITE_TOKEN1_ADDRESS`).

3. **Start the Autonomous Keeper** *(configure `KEEPER_PRIVATE_KEY` in `keeper/.env`)*
   ```bash
   cd keeper
   npx tsx src/index.ts
   ```

4. **Trigger Price Drift & Watch Automatic Swapless Rebalancing**
   ```bash
   # Automatically moves spot price into the nearest 20% edge zone without draining either token
   forge script script/SimulateTriggers.s.sol \
     --rpc-url http://127.0.0.1:8545 \
     --sender 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 \
     --unlocked \
     --broadcast
   ```
   *(Or explicitly force direction with `--sig "movePriceHigher()"` or `--sig "movePriceLower()"`.)*

5. **Launch the Frontend Dashboard**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` in your browser, connect MetaMask to `Anvil Localnet (Chain ID 31337)`, and test **Any-Ratio Deposits**, **Pro-Rata Withdrawals**, **Directional Fee Skew**, and the live **Rebalance Activity Ledger**. 🎉

---

## 🔄 How the Swapless Rebalance Lifecycle Works

```
  🟢 [LP Deposits Any Ratio (e.g., 100% TKNA or 80/20)]
       │
       ▼  Tokens enter idle0 / idle1; shares minted at EMA price (0 swaps)
  🔵 [Keeper Polls Pool & Vault State (every 3s)]
       │
       ├──► Trigger A: Out-of-Range (currentTick < lower || currentTick >= upper)
       ├──► Trigger B: Bounded 20% Edge Proximity (or on-chain rebalanceDue == true)
       └──► Trigger C: Idle Reserve Absorption (idleRatioBps >= IDLE_THRESHOLD_BPS)
       │
       ▼  Passes Guards (keeperOnly, cooldown, |spot - ema| <= maxDeviationBps)
  📐 [Solver Computes Optimal Bounds [newLower, newUpper] & Dust]
       │
       ▼  No-Op Guard verifies range changed (or meaningful idle / rebalanceDue)
  ⚡ [Atomic unlockCallback Execution on PoolManager]
       │
       ├── 1. modifyLiquidity(-oldLiq)  ──► Collects principal + accrued LP fees
       ├── 2. inv = idle + returned     ──► Merges all dust & new deposits
       ├── 3. modifyLiquidity(+newLiq)  ──► Deploys asymmetric range (1-wei clamped)
       └── 4. _settleNet + reset flags  ──► Settles deltas to 0; rebalanceDue = false
       │
       ▼
  📊 [Live Dashboard Updates: Active Range Shifts · Swap Volume = $0.00 · Skew Fees Active]
```

---

## 🛡️ Security, Guards & Verified Invariants

| Security Mechanism | Description |
| :--- | :--- |
| 🔒 **Hook-as-LP Gating** | `beforeAddLiquidity` rejects external liquidity injections (`sender != address(this)`), preserving exact vault accounting. |
| 📉 **EMA Manipulation Guard** | Continuous `_afterSwap` EMA check reverts `rebalance()` with `PriceDeviationTooHigh` if spot spikes beyond `maxDeviationBps`. |
| 🧱 **Inflation Attack Defense** | Permanently burns `DEAD_SHARES = 1000` to `address(0)` on initial deposit and validates `minShares` / `minAmount0` / `minAmount1` slippage bounds. |
| ⏱️ **Cooldown & Width Bounds** | Configurable `cooldown` timer, `minWidthTicks` / `maxWidthTicks` limits, and optional `keeperOnly` allowlist. |
| 🔁 **Reentrancy & Rounding Safety** | OpenZeppelin `ReentrancyGuard` on `deposit`, `withdraw`, `rebalance`, plus a 1-wei round-up loop preventing `PoolManager` overdraws. |
| ✅ **7 Verified Core Invariants** | Conservation of shares, zero swap counter change during `rebalance()`, value preservation, zero unsettled transient deltas, zero cross-user withdrawal leakage, EMA deviation rejection, and directional fee monotonicity. |

---

## 📜 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

## 👥 Acknowledgements

Built on [Uniswap v4 Core](https://github.com/Uniswap/v4-core), [Uniswap v4 Periphery](https://github.com/Uniswap/v4-periphery), and [Foundry](https://github.com/foundry-rs/foundry).

⭐ If you find RangeFit useful, consider giving the repository a star! ⭐
