// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ErolendVaultV1, IVaultControlsV1} from "./ErolendVaultV1.sol";
import {IStrategyAdapter} from "../interfaces/IStrategyAdapter.sol";

/// @notice A separately reviewed verifier checks live independent prices and liquidity for entry only.
interface IStrategyQualificationV1 {
    function qualified(address asset, address adapter, uint256 amount) external view returns (bool);
}

contract ErolendVaultFactoryV1 is IVaultControlsV1 {
    error Forbidden();
    error InvalidConfig();
    error CapExceeded();

    address public constant stablecoin = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address public constant wrappedNative = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    uint256 public constant REVIEW_DELAY = 2 days;

    address public immutable governance;
    address public immutable guardian;
    address public immutable reviewer;
    bytes32 public immutable releaseCommitment;
    bool public depositsOpen;
    uint256 public activationTime;

    struct Strategy {
        address asset;
        address verifier;
        bytes32 adapterHash;
        bytes32 verifierHash;
        bytes32 review;
        uint128 cap;
        uint64 reviewAfter;
        uint64 expires;
        bool admitted;
        bool revoked;
    }

    mapping(address owner => mapping(address asset => address)) public vaultOf;
    mapping(address asset => uint256) public outstandingPrincipal;
    mapping(address adapter => Strategy) public strategies;
    mapping(address adapter => uint256) public strategyExposure;

    constructor(address governance_, address guardian_, address reviewer_, bytes32 review_) {
        if (
            (block.chainid != 99901 && block.chainid != 31337) || governance_ == address(0) || guardian_ == address(0)
                || reviewer_ == address(0) || governance_ == guardian_ || governance_ == reviewer_
                || guardian_ == reviewer_ || stablecoin.code.length == 0 || wrappedNative.code.length == 0
                || review_ == bytes32(0)
        ) revert InvalidConfig();
        governance = governance_;
        guardian = guardian_;
        reviewer = reviewer_;
        releaseCommitment = review_;
    }

    function vaultCap(address asset) public pure returns (uint256) {
        if (asset == stablecoin) return 250e6;
        if (asset == wrappedNative) return 4 ether;
        return 0;
    }

    function scheduleActivation(bytes32 review) external {
        if (msg.sender != governance || depositsOpen || review != releaseCommitment) revert Forbidden();
        activationTime = block.timestamp + REVIEW_DELAY;
        emit ActivationScheduled(activationTime);
    }

    function activate(bytes32 review) external {
        if (
            msg.sender != governance || activationTime == 0 || block.timestamp < activationTime
                || review != releaseCommitment
        ) revert Forbidden();
        depositsOpen = true;
        activationTime = 0;
        emit EntryChanged(true);
    }

    function pause() external {
        if (msg.sender != guardian && msg.sender != governance) revert Forbidden();
        depositsOpen = false;
        activationTime = 0;
        emit EntryChanged(false);
    }

    function createVault(address asset) external returns (address vault) {
        if (!depositsOpen || vaultCap(asset) == 0 || vaultOf[msg.sender][asset] != address(0)) revert Forbidden();
        vault = address(new ErolendVaultV1(msg.sender, asset));
        vaultOf[msg.sender][asset] = vault;
        emit VaultCreated(msg.sender, asset, vault);
    }

    function recordDeposit(address owner, address asset, uint256 amount) external {
        _onlyVault(owner, asset);
        if (!depositsOpen) revert Forbidden();
        uint256 total = outstandingPrincipal[asset] + amount;
        if (total > vaultCap(asset) * 4) revert CapExceeded();
        outstandingPrincipal[asset] = total;
    }

    function releaseDeposit(address owner, address asset, uint256 amount) external {
        _onlyVault(owner, asset);
        outstandingPrincipal[asset] -= amount;
    }

    function proposeStrategy(
        address adapter,
        address asset,
        address verifier,
        uint128 cap,
        uint64 expires,
        bytes32 review
    ) external {
        if (msg.sender != governance) revert Forbidden();
        if (
            vaultCap(asset) == 0 || adapter.code.length == 0 || verifier.code.length == 0 || cap == 0
                || cap > vaultCap(asset) || expires <= block.timestamp + REVIEW_DELAY
                || expires > block.timestamp + 30 days || review == bytes32(0)
                || strategies[adapter].asset != address(0) || IStrategyAdapter(adapter).asset() != asset
        ) revert InvalidConfig();
        strategies[adapter] = Strategy(
            asset,
            verifier,
            adapter.codehash,
            verifier.codehash,
            review,
            cap,
            uint64(block.timestamp + REVIEW_DELAY),
            expires,
            false,
            false
        );
        emit StrategyProposed(adapter, asset, review);
    }

    function admitStrategy(address adapter, bytes32 review) external {
        Strategy storage strategy = strategies[adapter];
        if (
            msg.sender != reviewer || strategy.asset == address(0) || strategy.revoked || strategy.admitted
                || block.timestamp < strategy.reviewAfter || block.timestamp >= strategy.expires
                || review != strategy.review || adapter.codehash != strategy.adapterHash
                || strategy.verifier.codehash != strategy.verifierHash
        ) revert Forbidden();
        strategy.admitted = true;
        emit StrategyAdmission(adapter, true);
    }

    function revokeStrategy(address adapter) external {
        if (msg.sender != guardian && msg.sender != governance && msg.sender != reviewer) revert Forbidden();
        if (strategies[adapter].asset == address(0)) revert InvalidConfig();
        strategies[adapter].revoked = true;
        emit StrategyAdmission(adapter, false);
    }

    function matches(address adapter, address asset) public view returns (bool) {
        Strategy storage strategy = strategies[adapter];
        return strategy.admitted && strategy.asset == asset && adapter.codehash == strategy.adapterHash;
    }

    function reserveStrategy(address owner, address asset, address adapter, uint256 amount) external {
        _onlyVault(owner, asset);
        Strategy storage strategy = strategies[adapter];
        if (
            !depositsOpen || !matches(adapter, asset) || strategy.revoked || block.timestamp >= strategy.expires
                || strategy.verifier.codehash != strategy.verifierHash
                || !IStrategyQualificationV1(strategy.verifier).qualified(asset, adapter, amount)
        ) revert Forbidden();
        uint256 exposure = strategyExposure[adapter] + amount;
        if (exposure > strategy.cap) revert CapExceeded();
        strategyExposure[adapter] = exposure;
    }

    function releaseStrategy(address owner, address asset, address adapter, uint256 amount) external {
        _onlyVault(owner, asset);
        strategyExposure[adapter] -= amount;
    }

    function _onlyVault(address owner, address asset) private view {
        if (vaultOf[owner][asset] != msg.sender) revert Forbidden();
    }

    event ActivationScheduled(uint256 activateAfter);
    event EntryChanged(bool open);
    event VaultCreated(address indexed owner, address indexed asset, address vault);
    event StrategyProposed(address indexed adapter, address indexed asset, bytes32 review);
    event StrategyAdmission(address indexed adapter, bool admitted);
}
