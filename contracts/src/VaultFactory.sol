// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {AssetRegistry} from "./AssetRegistry.sol";
import {StrategyRegistry} from "./StrategyRegistry.sol";
import {PersonalVault} from "./PersonalVault.sol";

contract VaultFactory {
    error VaultUnavailable();

    AssetRegistry public immutable assets;
    StrategyRegistry public immutable strategies;
    bool public immutable creationEnabled;
    mapping(address => mapping(address => address)) public vaultOf;

    constructor(AssetRegistry assets_, StrategyRegistry strategies_, bool creationEnabled_) {
        assets = assets_;
        strategies = strategies_;
        creationEnabled = creationEnabled_ && block.chainid != 99901
            && (block.chainid != 99801 || strategies_.reviewer() == address(0));
    }

    function createVault(address asset) external returns (address) {
        return _create(asset, address(0), 0);
    }

    function createVaultWithFee(address asset, address recipient, uint16 feeBps) external returns (address) {
        if (recipient == address(0) || feeBps == 0 || block.chainid == 99801) revert VaultUnavailable();
        return _create(asset, recipient, feeBps);
    }

    function _create(address asset, address recipient, uint16 feeBps) private returns (address vault) {
        if (
            !creationEnabled || block.chainid == 99901 || assets.paused() || assets.cap(asset) == 0
                || vaultOf[msg.sender][asset] != address(0)
        ) {
            revert VaultUnavailable();
        }
        vault = address(new PersonalVault(msg.sender, asset, assets, strategies, recipient, feeBps));
        vaultOf[msg.sender][asset] = vault;
        emit VaultCreated(msg.sender, asset, vault);
    }

    event VaultCreated(address indexed owner, address indexed asset, address vault);
}
