// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {AssetRegistry} from "../AssetRegistry.sol";
import {StrategyRegistry} from "../StrategyRegistry.sol";
import {VaultFactory} from "../VaultFactory.sol";

/// @notice Review artifact with permanently closed creation and strategy admission.
contract ProductionCandidateFactory is VaultFactory {
    error CandidateConfiguration();

    address public constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address public constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    uint256 public constant USDC_CAP = 1_000e6;
    uint256 public constant WHYPE_CAP = 10 ether;
    bytes32 public immutable reviewCommitment;

    constructor(AssetRegistry assets_, StrategyRegistry strategies_, bytes32 reviewCommitment_)
        VaultFactory(assets_, strategies_, false)
    {
        if (
            reviewCommitment_ == bytes32(0) || assets_.wrappedNative() != WHYPE || assets_.cap(USDC) != USDC_CAP
                || assets_.cap(WHYPE) != WHYPE_CAP || assets_.guardian() != strategies_.guardian()
                || strategies_.reviewer() != address(0)
        ) revert CandidateConfiguration();
        reviewCommitment = reviewCommitment_;
    }
}
