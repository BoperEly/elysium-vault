// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

library RiskManager {
    uint256 internal constant MAX_EXPOSURE_BPS = 2_000;
    uint256 internal constant MIN_ENTRY_VALUE_BPS = 9_900;
    uint256 internal constant MAX_DEADLINE = 10 minutes;
    error RiskLimit();

    function validateAllocation(uint256 idle, uint256 amount) internal pure {
        if (amount == 0 || amount > Math.mulDiv(idle, MAX_EXPOSURE_BPS, 10_000)) revert RiskLimit();
    }

    function validateEntryValue(uint256 amount, uint256 markedValue) internal pure {
        if (markedValue < Math.mulDiv(amount, MIN_ENTRY_VALUE_BPS, 10_000, Math.Rounding.Ceil)) revert RiskLimit();
    }

    function validateDeadline(uint256 deadline) internal view {
        if (deadline < block.timestamp || deadline > block.timestamp + MAX_DEADLINE) revert RiskLimit();
    }
}
