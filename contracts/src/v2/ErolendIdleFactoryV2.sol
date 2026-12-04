// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ErolendVaultV1, IVaultControlsV1} from "../v1/ErolendVaultV1.sol";

contract ErolendIdleFactoryV2 is IVaultControlsV1 {
    error Forbidden();
    error InvalidConfig();
    error CapExceeded();

    uint256 public constant VERSION = 2;
    address public constant stablecoin = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address public constant wrappedNative = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address public immutable administrator;
    bool public depositsOpen;
    mapping(address owner => mapping(address asset => address vault)) public vaultOf;
    mapping(address asset => uint256 principal) public outstandingPrincipal;

    event EntryChanged(bool open);
    event VaultCreated(address indexed owner, address indexed asset, address vault);

    constructor(address administrator_) {
        if (
            (block.chainid != 99901 && block.chainid != 31337) || administrator_ == address(0)
                || stablecoin.code.length == 0 || wrappedNative.code.length == 0
        ) revert InvalidConfig();
        administrator = administrator_;
    }

    function setDepositsOpen(bool open) external {
        if (msg.sender != administrator) revert Forbidden();
        depositsOpen = open;
        emit EntryChanged(open);
    }

    function vaultCap(address asset) public pure returns (uint256) {
        if (asset == stablecoin) return 250e6;
        if (asset == wrappedNative) return 4 ether;
        return 0;
    }

    function createVault(address asset) external returns (address vault) {
        if (!depositsOpen || vaultCap(asset) == 0 || vaultOf[msg.sender][asset] != address(0)) revert Forbidden();
        vault = address(new ErolendVaultV1(msg.sender, asset));
        vaultOf[msg.sender][asset] = vault;
        emit VaultCreated(msg.sender, asset, vault);
    }

    function recordDeposit(address owner, address asset, uint256 amount) external {
        if (!depositsOpen || vaultOf[owner][asset] != msg.sender) revert Forbidden();
        uint256 total = outstandingPrincipal[asset] + amount;
        if (total > vaultCap(asset) * 4) revert CapExceeded();
        outstandingPrincipal[asset] = total;
    }

    function releaseDeposit(address owner, address asset, uint256 amount) external {
        if (vaultOf[owner][asset] != msg.sender) revert Forbidden();
        outstandingPrincipal[asset] -= amount;
    }

    function matches(address, address) external pure returns (bool) {
        return false;
    }

    function reserveStrategy(address, address, address, uint256) external pure {
        revert Forbidden();
    }

    function releaseStrategy(address, address, address, uint256) external pure {
        revert Forbidden();
    }
}
