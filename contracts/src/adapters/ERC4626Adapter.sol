// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IStrategyAdapter, IPartialStrategyAdapter} from "../interfaces/IStrategyAdapter.sol";

/// @notice Unregistered reference adapter. Admission requires an independently reviewed immutable market.
contract ERC4626Adapter is IStrategyAdapter, IPartialStrategyAdapter, ReentrancyGuard {
    using SafeERC20 for IERC20;

    error InvalidMarket();
    error InvalidPosition();
    error RewardsUnsupported();

    IERC4626 public immutable market;
    address public immutable asset;
    mapping(address => uint256) public positionUnits;

    constructor(IERC4626 market_) {
        if (address(market_).code.length == 0) revert InvalidMarket();
        address asset_ = market_.asset();
        if (asset_.code.length == 0 || asset_ == address(market_)) revert InvalidMarket();
        market = market_;
        asset = asset_;
    }

    function value(address vault) external view nonReentrantView returns (uint256) {
        uint256 shares = positionUnits[vault];
        if (shares == 0) return 0;
        if (shares > market.maxRedeem(address(this))) revert InvalidPosition();
        return market.previewRedeem(shares);
    }

    function enter(uint256 assets, uint256 minimumUnits, uint256 deadline) external nonReentrant {
        if (
            block.timestamp > deadline || assets == 0 || minimumUnits == 0 || positionUnits[msg.sender] != 0
                || assets > market.maxDeposit(address(this))
        ) revert InvalidPosition();

        IERC20 token = IERC20(asset);
        uint256 idle = token.balanceOf(address(this));
        uint256 existingShares = market.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), assets);
        if (token.balanceOf(address(this)) != idle + assets) revert InvalidPosition();

        token.forceApprove(address(market), assets);
        uint256 minted = market.deposit(assets, address(this));
        token.forceApprove(address(market), 0);
        if (
            minted < minimumUnits || market.balanceOf(address(this)) != existingShares + minted
                || token.balanceOf(address(this)) != idle
        ) revert InvalidPosition();
        positionUnits[msg.sender] = minted;
    }

    function exit(uint256 minimumAssets, uint256 deadline) external nonReentrant {
        _redeem(positionUnits[msg.sender], minimumAssets, deadline);
    }

    function exitPartial(uint256 units, uint256 minimumAssets, uint256 deadline) external nonReentrant {
        if (units >= positionUnits[msg.sender] || minimumAssets == 0) revert InvalidPosition();
        _redeem(units, minimumAssets, deadline);
    }

    function _redeem(uint256 shares, uint256 minimumAssets, uint256 deadline) private {
        if (block.timestamp > deadline || shares == 0 || shares > market.maxRedeem(address(this))) {
            revert InvalidPosition();
        }
        positionUnits[msg.sender] -= shares;
        IERC20 token = IERC20(asset);
        uint256 idle = token.balanceOf(address(this));
        uint256 existingShares = market.balanceOf(address(this));
        uint256 proceeds = market.redeem(shares, address(this), address(this));
        if (
            proceeds < minimumAssets || token.balanceOf(address(this)) != idle + proceeds
                || market.balanceOf(address(this)) != existingShares - shares
        ) revert InvalidPosition();
        if (proceeds != 0) {
            uint256 recipientBefore = token.balanceOf(msg.sender);
            token.safeTransfer(msg.sender, proceeds);
            if (token.balanceOf(address(this)) != idle || token.balanceOf(msg.sender) != recipientBefore + proceeds) {
                revert InvalidPosition();
            }
        }
    }

    function claim(uint256, uint256) external pure {
        // Compounding returns are already represented in previewRedeem.
        revert RewardsUnsupported();
    }
}
