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
import {IStrategyAdapter, IPartialStrategyAdapter} from "./interfaces/IStrategyAdapter.sol";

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
    error ChainRestricted();
    error InsufficientFeeLiquidity();
    error AllocationPermissionUnavailable();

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

    struct AllocationPermission {
        uint128 maximumAssets;
        uint64 deadline;
        uint256 minimumUnits;
    }

    AllocationPermission public allocationPermission;

    constructor(
        address owner_,
        address asset_,
        AssetRegistry assets_,
        StrategyRegistry strategies_,
        address feeRecipient_,
        uint16 feeBps_
    ) {
        if (
            block.chainid == 99901 || (block.chainid == 99801 && (feeBps_ != 0 || strategies_.reviewer() != address(0)))
        ) {
            revert ChainRestricted();
        }
        if (owner_ == address(0) || assets_.cap(asset_) == 0 || feeBps_ > 1_000) {
            revert InvalidAmount();
        }
        if ((feeBps_ == 0) != (feeRecipient_ == address(0))) revert InvalidAmount();
        if (feeRecipient_ == address(this)) revert InvalidAmount();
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
        uint256 reserved = feeClaimable + _pendingFeeReserve();
        uint256 idle = idleAssets();
        return idle > reserved ? idle - reserved : 0;
    }

    function _pendingFeeReserve() private view returns (uint256) {
        return activeAdapter == address(0) ? 0 : _unassessedFee();
    }

    function claimFees() external nonReentrant {
        if (msg.sender != feeRecipient) revert Unauthorized();
        uint256 amount = feeClaimable;
        if (amount == 0) revert InvalidAmount();
        if (idleAssets() < amount + _pendingFeeReserve()) revert InsufficientFeeLiquidity();
        feeClaimable = 0;
        _payToken(feeRecipient, amount);
        emit FeesClaimed(amount);
    }

    function realizedPnl() external view nonReentrantView returns (int256) {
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
        delete allocationPermission;
        executor = next;
        emit ExecutorSet(next);
    }

    function approveAdapter(address adapter) external onlyOwner nonReentrant {
        if (adapter != address(0) && !strategies.enabled(adapter, address(asset))) revert StrategyUnavailable();
        delete allocationPermission;
        approvedAdapter = adapter;
        emit AdapterSet(adapter);
    }

    function authorizeAllocation(uint128 maximumAssets, uint256 minimumUnits, uint64 deadline)
        external
        onlyOwner
        nonReentrant
    {
        if (block.chainid == 99901 || block.chainid == 99801) revert ChainRestricted();
        if (executor == address(0) || !strategies.enabled(approvedAdapter, address(asset))) {
            revert AllocationPermissionUnavailable();
        }
        if (maximumAssets == 0 || minimumUnits == 0) revert InvalidAmount();
        RiskManager.validateDeadline(deadline);
        allocationPermission = AllocationPermission(maximumAssets, deadline, minimumUnits);
        emit AllocationAuthorized(executor, approvedAdapter, maximumAssets, minimumUnits, deadline);
    }

    function revokeAllocation() external onlyOwner nonReentrant {
        delete allocationPermission;
        emit AllocationRevoked();
    }

    function deposit(uint256 amount) external onlyOwner nonReentrant {
        uint256 beforeBalance = idleAssets();
        _checkDeposit(beforeBalance, amount);
        uint256 ownerBalance = asset.balanceOf(msg.sender);
        asset.safeTransferFrom(msg.sender, address(this), amount);
        if (amount > ownerBalance || asset.balanceOf(msg.sender) != ownerBalance - amount) revert InvalidSettlement();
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
        if (block.chainid == 99901 || block.chainid == 99801) revert ChainRestricted();
        if (assets.paused()) revert DepositsPaused();
        address adapter = approvedAdapter;
        if (activeAdapter != address(0) || !strategies.enabled(adapter, address(asset))) revert StrategyUnavailable();
        if (minimumUnits == 0) revert InvalidAmount();
        if (msg.sender != owner) {
            AllocationPermission memory permission = allocationPermission;
            if (
                amount > permission.maximumAssets || minimumUnits < permission.minimumUnits
                    || deadline > permission.deadline
            ) {
                revert AllocationPermissionUnavailable();
            }
            delete allocationPermission;
            emit AllocationRevoked();
        }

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

    function exitPartial(uint256 units, uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        if (units == 0 || units >= positionUnits || minimumAssets == 0) revert InvalidAmount();
        address adapter = _exitAdapter(deadline);
        uint256 cost = Math.mulDiv(positionCost, units, positionUnits);
        uint256 remaining = positionUnits - units;
        uint256 beforeBalance = idleAssets();
        IPartialStrategyAdapter(adapter).exitPartial(units, minimumAssets, deadline);
        uint256 proceeds = idleAssets() - beforeBalance;
        if (proceeds < minimumAssets || IStrategyAdapter(adapter).positionUnits(address(this)) != remaining) {
            revert InvalidSettlement();
        }
        int256 pnl = proceeds.toInt256() - cost.toInt256();
        grossRealizedPnl += pnl;
        positionUnits = remaining;
        positionCost -= cost;
        emit PartiallyExited(adapter, units, proceeds, pnl);
    }

    function emergencyExit(uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        delete allocationPermission;
        executor = address(0);
        approvedAdapter = address(0);
        emit AllocationRevoked();
        emit ExecutorSet(address(0));
        emit AdapterSet(address(0));
        _exit(minimumAssets, deadline);
    }

    function recoverForcedNative() external onlyOwner nonReentrant {
        uint256 amount = address(this).balance;
        if (amount == 0) revert InvalidAmount();
        (bool success,) = owner.call{value: amount}("");
        if (!success) revert NativeTransferFailed();
        emit ForcedNativeRecovered(amount);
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
        emit Claimed(adapter, proceeds);
    }

    function _exitAdapter(uint256 deadline) private view returns (address adapter) {
        adapter = activeAdapter;
        if (adapter == address(0)) revert StrategyUnavailable();
        if (!strategies.matches(adapter, address(asset))) revert StrategyUnavailable();
        RiskManager.validateDeadline(deadline);
    }

    function _exit(uint256 minimumAssets, uint256 deadline) private {
        address adapter = _exitAdapter(deadline);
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
        uint256 fee = _settleFee();
        emit Exited(adapter, proceeds, pnl, fee);
    }

    function _settleFee() private returns (uint256 fee) {
        fee = _unassessedFee();
        feeAccrued += fee;
        feeClaimable += fee;
    }

    function _unassessedFee() private view returns (uint256) {
        if (feeBps == 0 || grossRealizedPnl <= 0) return 0;
        // The reserve only covers additional fees on lifetime realized net profit.
        uint256 target = Math.mulDiv(grossRealizedPnl.toUint256(), feeBps, 10_000);
        return target > feeAccrued ? target - feeAccrued : 0;
    }

    function _checkDeposit(uint256 idle, uint256 amount) private view {
        if (block.chainid == 99901) revert ChainRestricted();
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
            uint256 beforeWrapped = idleAssets();
            IWrappedNative(address(asset)).withdraw(amount);
            if (address(this).balance != beforeBalance + amount || idleAssets() != beforeWrapped - amount) {
                revert InvalidSettlement();
            }
            (bool success,) = owner.call{value: amount}("");
            if (!success) revert NativeTransferFailed();
        } else {
            _payToken(owner, amount);
        }
        emit Withdrawn(amount, unwrap);
    }

    function _payToken(address recipient, uint256 amount) private {
        uint256 beforeVault = idleAssets();
        uint256 beforeRecipient = asset.balanceOf(recipient);
        asset.safeTransfer(recipient, amount);
        if (idleAssets() != beforeVault - amount || asset.balanceOf(recipient) != beforeRecipient + amount) {
            revert InvalidSettlement();
        }
    }

    event PartiallyExited(address indexed adapter, uint256 units, uint256 proceeds, int256 realizedPnl);
    event Deposited(uint256 assets);
    event Withdrawn(uint256 assets, bool unwrapped);
    event ExecutorSet(address indexed executor);
    event AllocationAuthorized(
        address indexed executor, address indexed adapter, uint128 maximumAssets, uint256 minimumUnits, uint64 deadline
    );
    event AllocationRevoked();
    event ForcedNativeRecovered(uint256 assets);
    event AdapterSet(address indexed adapter);
    event Allocated(address indexed adapter, uint256 assets, uint256 units);
    event Exited(address indexed adapter, uint256 proceeds, int256 realizedPnl, uint256 fee);
    event FeesClaimed(uint256 assets);
    event Claimed(address indexed adapter, uint256 assets);
}
