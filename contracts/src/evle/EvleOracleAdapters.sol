// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IEvleRiskSource} from "./EvleMarket.sol";

interface IEvleQuoteFeed {
    function pair() external view returns (address collateral, address loan);
    function quote() external view returns (uint256 price, uint256 observedAt);
}

interface IEvleLiquidationDepth {
    function pair() external view returns (address collateral, address loan);
    function stressedProceeds() external view returns (uint256 assets, uint256 observedAt);
}

interface IEvleSequencerGate {
    function status() external view returns (bool safe, uint256 observedAt);
}

interface IMirroredRound {
    function mirror() external view returns (address);
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

interface IPriceMirror {
    function relay() external view returns (address);
}

/// @notice One candidate reference source. Both bridge observations must pass the market's age limit.
contract EvleMirroredUsdQuote is IEvleQuoteFeed {
    error InvalidRound();

    address private constant HYPE_FEED = 0x5EfF25C1641A88A29a65D4730f090b06adB4B344;
    address private constant USDC_FEED = 0x8020D819290278E51F79848EC641704d004AF472;
    address private constant MIRROR = 0x11FFef5BA283cC80d85a680aB992EfE3cd82D04a;
    address private constant RELAY = 0x6C141FB723fDE136D0686B14830Edc9508A2665f;
    bytes32 private constant FEED_RUNTIME = 0x3bfc31094c925e0d4abc77579b386cf7b50798d00a3e91ad4f4849c4b1d26994;
    bytes32 private constant MIRROR_RUNTIME = 0xe440789f0ea5865f2f4ee47009cb7962c47b95457f243bfaa3786d994a63d26b;

    function pair() external pure returns (address collateral, address loan) {
        return (0xbA876237B0F021A6c6D852d6c26E107997cC5E81, 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65);
    }

    function _read(address feed) private view returns (uint256 price, uint256 observedAt) {
        if (
            feed.codehash != FEED_RUNTIME || IMirroredRound(feed).decimals() != 8
                || IMirroredRound(feed).mirror() != MIRROR
        ) {
            revert InvalidRound();
        }
        (uint80 round, int256 answer,, uint256 updatedAt, uint80 answeredIn) = IMirroredRound(feed).latestRoundData();
        // This exact relay forwards the source answer and timestamp, and the mirror enforces monotonically newer timestamps.
        // Its two round-id fields are intentional zero placeholders, not Chainlink round identifiers.
        if (round != 0 || answeredIn != 0 || answer <= 0 || updatedAt == 0 || updatedAt > block.timestamp) {
            revert InvalidRound();
        }
        return (uint256(answer), updatedAt);
    }

    function quote() external view returns (uint256 price, uint256 observedAt) {
        if (MIRROR.codehash != MIRROR_RUNTIME || IPriceMirror(MIRROR).relay() != RELAY) revert InvalidRound();
        (uint256 hype, uint256 hypeTime) = _read(HYPE_FEED);
        (uint256 usd, uint256 usdTime) = _read(USDC_FEED);
        return (Math.mulDiv(hype, 1e18, usd), Math.min(hypeTime, usdTime));
    }
}

/// @notice Use only after source independence, bridge, sequencer and stressed exit assumptions are reviewed.
contract EvleRiskPolicy is IEvleRiskSource {
    error InvalidSource();

    address private constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address private constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    IEvleQuoteFeed private immutable primary;
    IEvleQuoteFeed private immutable secondary;
    IEvleLiquidationDepth private immutable depth;
    IEvleSequencerGate private immutable sequencer;
    bytes32 private immutable primaryHash;
    bytes32 private immutable secondaryHash;
    bytes32 private immutable depthHash;
    bytes32 private immutable sequencerHash;

    constructor(
        IEvleQuoteFeed primary_,
        IEvleQuoteFeed secondary_,
        IEvleLiquidationDepth depth_,
        IEvleSequencerGate sequencer_
    ) {
        if (
            address(primary_) == address(secondary_) || address(depth_) == address(primary_)
                || address(depth_) == address(secondary_)
        ) {
            revert InvalidSource();
        }
        primary = primary_;
        secondary = secondary_;
        depth = depth_;
        if (address(sequencer_).code.length == 0) revert InvalidSource();
        sequencer = sequencer_;
        primaryHash = _pin(address(primary_));
        secondaryHash = _pin(address(secondary_));
        depthHash = _pin(address(depth_));
        sequencerHash = address(sequencer_).codehash;
    }

    function _pin(address target) private view returns (bytes32) {
        if (target.code.length == 0) revert InvalidSource();
        (address collateral, address loan) = IEvleQuoteFeed(target).pair();
        if (collateral != WHYPE || loan != USDC) revert InvalidSource();
        return target.codehash;
    }

    function pair() external pure returns (address collateral, address loan) {
        return (WHYPE, USDC);
    }

    function prices() external view returns (uint256 first, uint256 second, uint256 firstTime, uint256 secondTime) {
        if (address(primary).codehash != primaryHash || address(secondary).codehash != secondaryHash) {
            revert InvalidSource();
        }
        if (address(sequencer).codehash != sequencerHash) revert InvalidSource();
        (bool safe, uint256 observedAt) = sequencer.status();
        if (!safe || observedAt > block.timestamp || block.timestamp - observedAt > 5 minutes) revert InvalidSource();
        (first, firstTime) = primary.quote();
        (second, secondTime) = secondary.quote();
    }

    function liquidationDepth() external view returns (uint256 assets, uint256 observedAt) {
        if (address(depth).codehash != depthHash) revert InvalidSource();
        return depth.stressedProceeds();
    }
}
