// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {RiskManager} from "../RiskManager.sol";
import {IStrategyAdapter, IPartialStrategyAdapter} from "../interfaces/IStrategyAdapter.sol";

interface IVaultControlsV1 {
    function wrappedNative() external view returns (address);
    function vaultCap(address asset) external pure returns (uint256);
    function recordDeposit(address owner, address asset, uint256 amount) external;
    function releaseDeposit(address owner, address asset, uint256 amount) external;
    function reserveStrategy(address owner, address asset, address adapter, uint256 amount) external;
    function releaseStrategy(address owner, address asset, address adapter, uint256 amount) external;
    function matches(address adapter, address asset) external view returns (bool);
}

interface IWrappedHypeV1 {
    function deposit() external payable;
    function withdraw(uint256 amount) external;
}

contract ErolendVaultV1 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    error Forbidden();
    error InvalidAmount();
    error InvalidSettlement();

    address public immutable owner;
    IERC20 public immutable asset;
    IVaultControlsV1 public immutable controls;
    uint256 public principal;
    address public activeAdapter;
    uint256 public positionCost;
    uint256 public positionUnits;

    struct Grant {
        address executor;
        address adapter;
        uint256 amount;
        uint256 minimumUnits;
        uint64 deadline;
    }

    Grant public allocationGrant;

    constructor(address owner_, address asset_) {
        if (owner_ == address(0) || asset_.code.length == 0) revert Forbidden();
        owner = owner_;
        asset = IERC20(asset_);
        controls = IVaultControlsV1(msg.sender);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert Forbidden();
        _;
    }

    receive() external payable {
        if (msg.sender != address(asset) || msg.sender != controls.wrappedNative()) revert Forbidden();
    }

    function deposit(uint256 amount) external onlyOwner nonReentrant {
        uint256 beforeBalance = _reserveDeposit(amount);
        uint256 ownerBefore = asset.balanceOf(owner);
        asset.safeTransferFrom(owner, address(this), amount);
        if (asset.balanceOf(address(this)) != beforeBalance + amount || asset.balanceOf(owner) + amount != ownerBefore)
        {
            revert InvalidSettlement();
        }
        emit Deposited(amount);
    }

    function depositNative() external payable onlyOwner nonReentrant {
        if (address(asset) != controls.wrappedNative()) revert Forbidden();
        uint256 beforeBalance = _reserveDeposit(msg.value);
        IWrappedHypeV1(address(asset)).deposit{value: msg.value}();
        if (asset.balanceOf(address(this)) != beforeBalance + msg.value) revert InvalidSettlement();
        emit Deposited(msg.value);
    }

    function withdraw(uint256 amount, bool unwrap) external onlyOwner nonReentrant {
        _withdraw(amount, unwrap);
    }

    function withdrawAll(bool unwrap) external onlyOwner nonReentrant {
        if (activeAdapter != address(0)) revert Forbidden();
        _withdraw(asset.balanceOf(address(this)), unwrap);
    }

    function recoverNative() external onlyOwner nonReentrant {
        uint256 balance = address(this).balance;
        if (balance == 0) revert InvalidAmount();
        _sendNative(balance);
    }

    function authorizeAllocation(Grant calldata grant) external onlyOwner nonReentrant {
        if (
            grant.executor == address(0) || grant.amount == 0 || grant.minimumUnits == 0
                || !controls.matches(grant.adapter, address(asset))
        ) revert Forbidden();
        RiskManager.validateDeadline(grant.deadline);
        allocationGrant = grant;
        emit AllocationAuthorization(grant.executor, grant.adapter, grant.amount, grant.minimumUnits, grant.deadline);
    }

    function revokeAllocation() external onlyOwner nonReentrant {
        delete allocationGrant;
        emit AllocationAuthorization(address(0), address(0), 0, 0, 0);
    }

    function allocate(address adapter, uint256 amount, uint256 minimumUnits, uint256 deadline) external nonReentrant {
        if (activeAdapter != address(0) || minimumUnits == 0) revert Forbidden();
        if (msg.sender != owner) {
            Grant memory grant = allocationGrant;
            if (
                msg.sender != grant.executor || adapter != grant.adapter || amount != grant.amount
                    || minimumUnits < grant.minimumUnits || deadline > grant.deadline
            ) revert Forbidden();
        }
        delete allocationGrant;
        uint256 idle = asset.balanceOf(address(this));
        RiskManager.validateAllocation(idle, amount);
        RiskManager.validateDeadline(deadline);
        controls.reserveStrategy(owner, address(asset), adapter, amount);

        IStrategyAdapter strategy = IStrategyAdapter(adapter);
        if (strategy.positionUnits(address(this)) != 0) revert InvalidSettlement();
        asset.forceApprove(adapter, amount);
        strategy.enter(amount, minimumUnits, deadline);
        asset.forceApprove(adapter, 0);
        uint256 units = strategy.positionUnits(address(this));
        if (asset.balanceOf(address(this)) != idle - amount || units < minimumUnits) revert InvalidSettlement();
        RiskManager.validateEntryValue(amount, strategy.value(address(this)));
        activeAdapter = adapter;
        positionUnits = units;
        positionCost = amount;
        emit Allocated(adapter, amount, units);
    }

    /// @notice Set units to the entire position to close it. A zero minimum explicitly accepts a full loss.
    function settle(uint256 units, uint256 minimumAssets, uint256 deadline) external onlyOwner nonReentrant {
        address adapter = activeAdapter;
        if (adapter == address(0) || !controls.matches(adapter, address(asset))) revert Forbidden();
        if (units == 0 || units > positionUnits || (units < positionUnits && minimumAssets == 0)) {
            revert InvalidAmount();
        }
        RiskManager.validateDeadline(deadline);
        delete allocationGrant;
        uint256 closedCost = Math.mulDiv(positionCost, units, positionUnits);
        uint256 remaining = positionUnits - units;
        uint256 beforeBalance = asset.balanceOf(address(this));
        if (remaining == 0) IStrategyAdapter(adapter).exit(minimumAssets, deadline);
        else IPartialStrategyAdapter(adapter).exitPartial(units, minimumAssets, deadline);
        uint256 afterBalance = asset.balanceOf(address(this));
        if (
            afterBalance < beforeBalance + minimumAssets
                || IStrategyAdapter(adapter).positionUnits(address(this)) != remaining
        ) {
            revert InvalidSettlement();
        }
        uint256 proceeds = afterBalance - beforeBalance;
        positionUnits = remaining;
        positionCost -= closedCost;
        if (remaining == 0) activeAdapter = address(0);
        controls.releaseStrategy(owner, address(asset), adapter, closedCost);
        if (proceeds < closedCost) _releasePrincipal(Math.min(principal, closedCost - proceeds));
        emit Settled(adapter, units, proceeds, closedCost);
    }

    function _reserveDeposit(uint256 amount) private returns (uint256 idle) {
        idle = asset.balanceOf(address(this));
        if (amount == 0 || idle + positionCost + amount > controls.vaultCap(address(asset))) revert InvalidAmount();
        controls.recordDeposit(owner, address(asset), amount);
        principal += amount;
    }

    function _withdraw(uint256 amount, bool unwrap) private {
        uint256 idle = asset.balanceOf(address(this));
        if (amount == 0 || amount > idle) revert InvalidAmount();
        if (principal > positionCost) _releasePrincipal(Math.min(amount, principal - positionCost));
        if (unwrap) {
            if (address(asset) != controls.wrappedNative()) revert Forbidden();
            uint256 beforeNative = address(this).balance;
            IWrappedHypeV1(address(asset)).withdraw(amount);
            if (address(this).balance != beforeNative + amount) revert InvalidSettlement();
            _sendNative(amount);
        } else {
            uint256 beforeOwner = asset.balanceOf(owner);
            asset.safeTransfer(owner, amount);
            if (asset.balanceOf(owner) != beforeOwner + amount) revert InvalidSettlement();
        }
        if (asset.balanceOf(address(this)) != idle - amount) revert InvalidSettlement();
        emit Withdrawn(amount, unwrap);
    }

    function _releasePrincipal(uint256 amount) private {
        if (amount != 0) {
            principal -= amount;
            controls.releaseDeposit(owner, address(asset), amount);
        }
    }

    function _sendNative(uint256 amount) private {
        (bool sent,) = owner.call{value: amount}("");
        if (!sent) revert InvalidSettlement();
    }

    event Deposited(uint256 assets);
    event Withdrawn(uint256 assets, bool nativeHype);
    event AllocationAuthorization(
        address indexed executor, address indexed adapter, uint256 amount, uint256 minimumUnits, uint64 deadline
    );
    event Allocated(address indexed adapter, uint256 assets, uint256 units);
    event Settled(address indexed adapter, uint256 units, uint256 proceeds, uint256 cost);
}
