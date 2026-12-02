// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IStrategyAdapter} from "./interfaces/IStrategyAdapter.sol";

contract StrategyRegistry {
    error Forbidden();
    error InvalidAdapter();

    address public immutable guardian;
    // Zero at deployment permanently closes strategy admission.
    address public immutable reviewer;

    struct Approval {
        address asset;
        bytes32 codeHash;
        bool enabled;
    }

    mapping(address => Approval) public approvals;

    constructor(address guardian_, address reviewer_) {
        if (guardian_ == address(0)) revert Forbidden();
        guardian = guardian_;
        reviewer = reviewer_;
    }

    function approve(address adapter, address asset, bytes32 reviewedCodeHash) external {
        if (msg.sender != reviewer) revert Forbidden();
        if (
            adapter.code.length == 0 || asset.code.length == 0 || adapter.codehash != reviewedCodeHash
                || IStrategyAdapter(adapter).asset() != asset || approvals[adapter].asset != address(0)
        ) revert InvalidAdapter();
        approvals[adapter] = Approval(asset, reviewedCodeHash, true);
        emit AdapterApproved(adapter, asset, reviewedCodeHash);
    }

    function disable(address adapter) external {
        if (msg.sender != guardian) revert Forbidden();
        if (!approvals[adapter].enabled) revert InvalidAdapter();
        approvals[adapter].enabled = false;
        emit AdapterDisabled(adapter);
    }

    function enabled(address adapter, address asset) external view returns (bool) {
        return approvals[adapter].enabled && matches(adapter, asset);
    }

    function matches(address adapter, address asset) public view returns (bool) {
        Approval memory approval = approvals[adapter];
        return approval.asset != address(0) && approval.asset == asset && approval.codeHash == adapter.codehash;
    }

    event AdapterApproved(address indexed adapter, address indexed asset, bytes32 codeHash);
    event AdapterDisabled(address indexed adapter);
}
