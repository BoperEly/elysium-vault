// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {AssetRegistry} from "./AssetRegistry.sol";
import {StrategyRegistry} from "./StrategyRegistry.sol";
import {RiskManager} from "./RiskManager.sol";
import {IStrategyAdapter} from "./interfaces/IStrategyAdapter.sol";

interface IWrappedNative {
    function deposit() external payable;
    function withdraw(uint256) external;
}

contract PersonalVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for uint256;
    using SafeCast for int256;

    error Unauthorized();
    error InvalidAmount();
    error DepositsPaused();
    error StrategyUnavailable();
    error InvalidSettlement();
    error NativeTransferFailed();

    address public immutable owner;
    IERC20 public immutable asset;
    AssetRegistry public immutable assets;
    StrategyRegistry public immutable strategies;
    address public immutable feeRecipient;
    uint16 public immutable feeBps;

    address public executor;
    address public approvedAdapter;
    address public activeAdapter;
    uint256 public positionCost;
    uint256 public positionUnits;
    uint256 public deposited;
    uint256 public withdrawn;
    int256 public grossRealizedPnl;
    uint256 public feeAccrued;
    uint256 public feeClaimable;
    uint256 private pendingRewards;

    constructor(
        address owner_,
        address asset_,
        AssetRegistry assets_,
        StrategyRegistry strategies_,
        address feeRecipient_,
        uint16 feeBps_
    ) {
        if (owner_ == address(0) || assets_.cap(asset_) == 0 || feeBps_ > 1_000) {
            revert InvalidAmount();
        }
        if ((feeBps_ == 0) != (feeRecipient_ == address(0))) revert InvalidAmount();
        owner = owner_;
        asset = IERC20(asset_);
        assets = assets_;
        strategies = strategies_;
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    receive() external payable {
        if (address(asset) != assets.wrappedNative() || msg.sender != address(asset)) revert Unauthorized();
    }

    function idleAssets() public view returns (uint256) {
        return asset.balanceOf(address(this));
    }

    function availableIdleAssets() external view nonReentrantView returns (uint256) {
        return _availableIdleAssets();
    }

    function _availableIdleAssets() private view returns (uint256) {
        uint256 reserved = feeClaimable + Math.mulDiv(pendingRewards, feeBps, 10_000, Math.Rounding.Ceil);
        return idleAssets() - reserved;
    }

    function claimFees() external nonReentrant {
        if (msg.sender != feeRecipient) revert Unauthorized();
        uint256 amount = feeClaimable;
        if (amount == 0) revert InvalidAmount();
        feeClaimable = 0;
        asset.safeTransfer(feeRecipient, amount);
        emit FeesClaimed(amount);
    }

    function realizedPnl() external view returns (int256) {
        return grossRealizedPnl - feeAccrued.toInt256();
    }

    function position()
        external
        view
        nonReentrantView
        returns (bool available, uint256 markedAssets, int256 unrealizedPnl)
    {
        IStrategyAdapter adapter = IStrategyAdapter(activeAdapter);
        if (address(adapter) == address(0)) return (true, 0, 0);
        if (!strategies.enabled(address(adapter), address(asset))) return (false, 0, 0);
        try adapter.value(address(this)) returns (uint256 value) {
            if (value > uint256(int256(type(int128).max))) return (false, 0, 0);
            return (true, value, value.toInt256() - positionCost.toInt256());
        } catch {
            return (false, 0, 0);
        }
    }

    function setExecutor(address next) external onlyOwner nonReentrant {
        executor = next;
        emit ExecutorSet(next);
    }

    function approveAdapter(address adapter) external onlyOwner nonReentrant {
        if (adapter != address(0) && !strategies.enabled(adapter, address(asset))) revert StrategyUnavailable();
        approvedAdapter = adapter;
        emit AdapterSet(adapter);
    }

    function deposit(uint256 amount) external onlyOwner nonReentrant {
        uint256 beforeBalance = idleAssets();
        _checkDeposit(beforeBalance, amount);
        asset.safeTransferFrom(msg.sender, address(this), amount);
        _recordDeposit(beforeBalance, amount);
    }

    function depositNative() external payable onlyOwner nonReentrant {
        if (address(asset) != assets.wrappedNative()) revert InvalidAmount();
        uint256 beforeBalance = idleAssets();
        _checkDeposit(beforeBalance, msg.value);
        IWrappedNative(address(asset)).deposit{value: msg.value}();
        _recordDeposit(beforeBalance, msg.value);
    }

    function withdraw(uint256 amount, bool unwrap) external onlyOwner nonReentrant {
        _withdraw(amount, unwrap);
    }

    function withdrawAll(bool unwrap) external onlyOwner nonReentrant {
        if (activeAdapter != address(0)) revert StrategyUnavailable();
        _withdraw(_availableIdleAssets(), unwrap);
    }

    function allocate(uint256 amount, uint256 minimumUnits, uint256 deadline) external nonReentrant {
        if (msg.sender != owner && msg.sender != executor) revert Unauthorized();
        if (assets.paused()) revert DepositsPaused();
        address adapter = approvedAdapter;
        if (activeAdapter != address(0) || !strategies.enabled(adapter, address(asset))) revert StrategyUnavailable();
        if (minimumUnits == 0) revert InvalidAmount();

        uint256 beforeBalance = idleAssets();
        RiskManager.validateAllocation(_availableIdleAssets(), amount);
        RiskManager.validateDeadline(deadline);
        IStrategyAdapter strategy = IStrategyAdapter(adapter);
        if (strategy.positionUnits(address(this)) != 0) revert InvalidSettlement();
        asset.forceApprove(adapter, amount);
        strategy.enter(amount, minimumUnits, deadline);
        asset.forceApprove(adapter, 0);

        uint256 units = strategy.positionUnits(address(this));
        if (idleAssets() != beforeBalance - amount || units < minimumUnits) revert InvalidSettlement();
        RiskManager.validateEntryValue(amount, strategy.value(address(this)));
        activeAdapter = adapter;
        positionCost = amount;
        positionUnits = units;
        emit Allocated(adapter, amount, units);
    }

    function exit(uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        if (minimumAssets == 0) revert InvalidAmount();
        _exit(minimumAssets, deadline);
    }

    function emergencyExit(uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        _exit(minimumAssets, deadline);
    }

    function claim(uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        address adapter = activeAdapter;
        if (!strategies.enabled(adapter, address(asset))) revert StrategyUnavailable();
        if (minimumAssets == 0) revert InvalidAmount();
        RiskManager.validateDeadline(deadline);
        uint256 beforeBalance = idleAssets();
        IStrategyAdapter(adapter).claim(minimumAssets, deadline);
        uint256 proceeds = idleAssets() - beforeBalance;
        if (proceeds < minimumAssets || IStrategyAdapter(adapter).positionUnits(address(this)) != positionUnits) {
            revert InvalidSettlement();
        }
        // Rewards settle in the deposit asset. Fee assessment waits until the position closes.
        grossRealizedPnl += proceeds.toInt256();
        pendingRewards += proceeds;
        emit Claimed(adapter, proceeds);
    }

    function _exit(uint256 minimumAssets, uint256 deadline) private {
        address adapter = activeAdapter;
        if (adapter == address(0)) revert StrategyUnavailable();
        (address reviewedAsset, bytes32 reviewedCodeHash,) = strategies.approvals(adapter);
        if (reviewedAsset != address(asset) || adapter.codehash != reviewedCodeHash) revert StrategyUnavailable();
        RiskManager.validateDeadline(deadline);
        uint256 beforeBalance = idleAssets();
        IStrategyAdapter(adapter).exit(minimumAssets, deadline);
        uint256 proceeds = idleAssets() - beforeBalance;
        if (proceeds < minimumAssets || IStrategyAdapter(adapter).positionUnits(address(this)) != 0) {
            revert InvalidSettlement();
        }

        int256 pnl = proceeds.toInt256() - positionCost.toInt256();
        grossRealizedPnl += pnl;
        activeAdapter = address(0);
        positionCost = 0;
        positionUnits = 0;
        pendingRewards = 0;
        uint256 fee = _settleFee();
        emit Exited(adapter, proceeds, pnl, fee);
    }

    function _settleFee() private returns (uint256 fee) {
        if (feeBps == 0 || grossRealizedPnl <= 0) return 0;
        // Losses reduce the lifetime base. The fee already paid is never charged a second time.
        uint256 target = Math.mulDiv(grossRealizedPnl.toUint256(), feeBps, 10_000);
        if (target <= feeAccrued) return 0;
        fee = target - feeAccrued;
        feeAccrued = target;
        feeClaimable += fee;
    }

    function _checkDeposit(uint256 idle, uint256 amount) private view {
        if (assets.paused()) revert DepositsPaused();
        if (amount == 0 || idle + positionCost + amount > assets.cap(address(asset))) revert InvalidAmount();
    }

    function _recordDeposit(uint256 beforeBalance, uint256 amount) private {
        if (idleAssets() != beforeBalance + amount) revert InvalidSettlement();
        deposited += amount;
        emit Deposited(amount);
    }

    function _withdraw(uint256 amount, bool unwrap) private {
        if (amount == 0 || amount > _availableIdleAssets()) revert InvalidAmount();
        withdrawn += amount;
        if (unwrap) {
            if (address(asset) != assets.wrappedNative()) revert InvalidAmount();
            uint256 beforeBalance = address(this).balance;
            IWrappedNative(address(asset)).withdraw(amount);
            if (address(this).balance != beforeBalance + amount) revert InvalidSettlement();
            (bool success,) = owner.call{value: amount}("");
            if (!success) revert NativeTransferFailed();
        } else {
            uint256 beforeBalance = asset.balanceOf(owner);
            asset.safeTransfer(owner, amount);
            if (asset.balanceOf(owner) != beforeBalance + amount) revert InvalidSettlement();
        }
        emit Withdrawn(amount, unwrap);
    }

    event Deposited(uint256 assets);
    event Withdrawn(uint256 assets, bool unwrapped);
    event ExecutorSet(address indexed executor);
    event AdapterSet(address indexed adapter);
    event Allocated(address indexed adapter, uint256 assets, uint256 units);
    event Exited(address indexed adapter, uint256 proceeds, int256 realizedPnl, uint256 fee);
    event FeesClaimed(uint256 assets);
    event Claimed(address indexed adapter, uint256 assets);
}
