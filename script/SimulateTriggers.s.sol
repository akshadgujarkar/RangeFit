// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";

import {RangeFitHook} from "../src/RangeFitHook.sol";
import {SimpleSwapHelper} from "../test/RangeFitRebalance.t.sol";

/// @title SimulateTriggersScript
/// @notice Swaps tokens on the Uniswap v4 pool to move spot price into the 20% edge trigger zone
///         (without draining either token to zero), so the keeper can immediately solve and execute
///         a swapless rebalance while keeping both tokens non-zero.
contract SimulateTriggersScript is Script {
    using PoolIdLibrary for PoolKey;
    using CurrencyLibrary for Currency;
    using StateLibrary for IPoolManager;

    address internal constant DEFAULT_HOOK = 0x7a808Ed36713Ad234133D3BE5A6F2696fEE708C0;
    address internal constant DEFAULT_SWAP_HELPER = 0xA51c1fc2f0D1a1b8494Ed1FE312d7C3a78Ed91C0;
    int24 internal constant MAX_STEP_TICKS = 400;

    /// @notice Automatically swaps tokens to push price into the nearest 20% edge trigger zone
    ///         (or recovers back into range if already out-of-range). Override via DIRECTION="up"|"down".
    function run() external {
        string memory dir = vm.envOr("DIRECTION", string("auto"));
        bytes32 dirHash = keccak256(bytes(dir));

        if (dirHash == keccak256(bytes("up")) || dirHash == keccak256(bytes("higher"))) {
            movePriceHigher();
            return;
        }
        if (dirHash == keccak256(bytes("down")) || dirHash == keccak256(bytes("lower"))) {
            movePriceLower();
            return;
        }

        RangeFitHook hook = _loadHook();
        require(hook.poolConfigured(), "Hook pool not configured");

        IPoolManager pm = hook.poolManager();
        (, int24 currentTick, , ) = pm.getSlot0(hook.poolId());
        (int24 lower, int24 upper, uint128 liq) = hook.position();

        if (liq == 0) {
            console2.log("Active liquidity is 0; keeper will deploy initial position from idle reserves.");
            return;
        }

        // If already below lower, swap UP back inside range; if above upper, swap DOWN back inside range.
        // Otherwise push toward the nearest boundary's 20% trigger zone.
        if (currentTick < lower) {
            movePriceHigher();
        } else if (currentTick >= upper) {
            movePriceLower();
        } else {
            int24 midTick = (lower + upper) / 2;
            if (currentTick >= midTick) {
                movePriceHigher();
            } else {
                movePriceLower();
            }
        }
    }

    /// @notice Swaps token1 -> token0 to move price HIGHER into the upper 20% trigger zone (retaining ~12% token0).
    function movePriceHigher() public {
        _movePrice(false);
    }

    /// @notice Swaps token0 -> token1 to move price LOWER into the lower 20% trigger zone (retaining ~12% token1).
    function movePriceLower() public {
        _movePrice(true);
    }

    function _movePrice(bool zeroForOne) internal {
        RangeFitHook hook = _loadHook();
        require(hook.poolConfigured(), "Hook pool not configured");

        IPoolManager pm = hook.poolManager();
        PoolId poolId = hook.poolId();
        (Currency c0, Currency c1, uint24 fee, int24 tickSpacing, IHooks hooks) = hook.poolKey();
        PoolKey memory poolKey = PoolKey({
            currency0: c0,
            currency1: c1,
            fee: fee,
            tickSpacing: tickSpacing,
            hooks: hooks
        });

        (uint160 spotPriceX96, int24 currentTick, , ) = pm.getSlot0(poolId);
        (int24 lower, int24 upper, uint128 liq) = hook.position();
        require(liq > 0, "No active liquidity to swap against");

        _logState(zeroForOne ? "BEFORE SWAP (Moving Price LOWER)" : "BEFORE SWAP (Moving Price HIGHER)", hook);

        if (zeroForOne && currentTick < lower) {
            console2.log("Price is already below tickLower; run movePriceHigher() or auto run() to re-enter range.");
            return;
        }
        if (!zeroForOne && currentTick >= upper) {
            console2.log("Price is already at/above tickUpper; run movePriceLower() or auto run() to re-enter range.");
            return;
        }

        // Stop ~12% inside the boundary (capped at 90 ticks) so spot enters the keeper's bounded
        // edge zone while keeping enough of the minority token for RangeMath to solve swaplessly.
        int24 width = upper - lower;
        int24 margin = (width * 12) / 100;
        if (margin < 10) margin = 10;
        if (margin > 90) margin = 90;
        if (margin >= width / 2) margin = width / 4;

        int24 finalTargetTick = zeroForOne ? lower + margin : upper - margin;

        if (zeroForOne && currentTick >= lower && currentTick <= finalTargetTick) {
            console2.log("Spot price is already in the lower 20% edge zone with both tokens present; keeper will rebalance.");
            return;
        }
        if (!zeroForOne && currentTick < upper && currentTick >= finalTargetTick) {
            console2.log("Spot price is already in the upper 20% edge zone with both tokens present; keeper will rebalance.");
            return;
        }

        address helperAddr = vm.envOr("SWAP_HELPER_ADDRESS", DEFAULT_SWAP_HELPER);
        address inputToken = zeroForOne ? Currency.unwrap(c0) : Currency.unwrap(c1);
        address broadcaster = _getBroadcaster();

        vm.startBroadcast();
        SimpleSwapHelper swapHelper = helperAddr.code.length > 0
            ? SimpleSwapHelper(helperAddr)
            : new SimpleSwapHelper(pm);

        IERC20(inputToken).approve(address(swapHelper), type(uint256).max);

        // Execute in bounded tick steps so EMA stays close to spot and sqrtPriceLimitX96 prevents draining.
        for (uint256 step = 0; step < 10; step++) {
            (spotPriceX96, currentTick, , ) = pm.getSlot0(poolId);

            if (zeroForOne && currentTick <= finalTargetTick) break;
            if (!zeroForOne && currentTick >= finalTargetTick) break;

            int24 stepTargetTick;
            if (zeroForOne) {
                int24 minStepTick = currentTick - MAX_STEP_TICKS;
                stepTargetTick = minStepTick > finalTargetTick ? minStepTick : finalTargetTick;
            } else {
                int24 maxStepTick = currentTick + MAX_STEP_TICKS;
                stepTargetTick = maxStepTick < finalTargetTick ? maxStepTick : finalTargetTick;
            }

            // Cap delta math within [lower, upper] in case spot started out-of-range before moving back in.
            int24 startTick = currentTick;
            if (startTick < lower) startTick = lower;
            if (startTick > upper) startTick = upper;
            uint160 sqrtStartX96 = TickMath.getSqrtPriceAtTick(startTick);
            uint160 sqrtEffectiveX96 = spotPriceX96;
            if (zeroForOne && spotPriceX96 > TickMath.getSqrtPriceAtTick(upper)) {
                sqrtEffectiveX96 = sqrtStartX96;
            } else if (!zeroForOne && spotPriceX96 < TickMath.getSqrtPriceAtTick(lower)) {
                sqrtEffectiveX96 = sqrtStartX96;
            }

            uint160 sqrtStepX96 = TickMath.getSqrtPriceAtTick(stepTargetTick);
            uint256 amountIn;
            if (zeroForOne && sqrtEffectiveX96 > sqrtStepX96) {
                amountIn = SqrtPriceMath.getAmount0Delta(sqrtStepX96, sqrtEffectiveX96, liq, true);
            } else if (!zeroForOne && sqrtStepX96 > sqrtEffectiveX96) {
                amountIn = SqrtPriceMath.getAmount1Delta(sqrtEffectiveX96, sqrtStepX96, liq, true);
            }

            // Add 5% buffer for dynamic swap fees; sqrtPriceLimitX96 guarantees exact stop at stepTargetTick.
            amountIn = (amountIn * 105) / 100 + 1 ether;

            if (block.chainid == 31337 && IERC20(inputToken).balanceOf(broadcaster) < amountIn) {
                MockERC20(inputToken).mint(broadcaster, amountIn * 2);
            }

            swapHelper.swap(poolKey, zeroForOne, -int256(amountIn), sqrtStepX96);
        }

        vm.stopBroadcast();

        _logState("AFTER SWAP (20% Edge Triggered - Keeper Will Rebalance)", hook);
    }

    function _loadHook() internal view returns (RangeFitHook) {
        address hookAddr = vm.envOr("RANGEFIT_HOOK_ADDRESS", DEFAULT_HOOK);
        return RangeFitHook(payable(hookAddr));
    }

    function _getBroadcaster() internal returns (address) {
        address[] memory wallets = vm.getWallets();
        return wallets.length > 0 ? wallets[0] : msg.sender;
    }

    function _logState(string memory header, RangeFitHook hook) internal view {
        IPoolManager pm = hook.poolManager();
        PoolId poolId = hook.poolId();
        (, int24 currentTick, , ) = pm.getSlot0(poolId);
        (int24 lower, int24 upper, uint128 liq) = hook.position();
        (uint256 inv0, uint256 inv1) = hook.inventory();

        console2.log("===", header, "===");
        console2.log("  Spot Tick:   ", vm.toString(int256(currentTick)));
        console2.log("  Lower Tick:  ", vm.toString(int256(lower)));
        console2.log("  Upper Tick:  ", vm.toString(int256(upper)));
        console2.log("  Liquidity:   ", uint256(liq));
        console2.log("  Inv0 / Inv1: ", inv0, inv1);
        console2.log("  RebalanceDue:", hook.rebalanceDue());
    }
}
