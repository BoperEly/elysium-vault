// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @notice A reviewed adapter must segregate positions by calling vault and pay all proceeds to that vault.
interface IStrategyAdapter {
    function asset() external view returns (address);
    function positionUnits(address vault) external view returns (uint256);
    function value(address vault) external view returns (uint256);
    function enter(uint256 assets, uint256 minimumUnits, uint256 deadline) external;
    function exit(uint256 minimumAssets, uint256 deadline) external;
    function claim(uint256 minimumAssets, uint256 deadline) external;
}

interface IPartialStrategyAdapter {
    function exitPartial(uint256 units, uint256 minimumAssets, uint256 deadline) external;
}
