// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {RiskManager} from "../RiskManager.sol";
import {IStrategyAdapter, IPartialStrategyAdapter} from "../interfaces/IStrategyAdapter.sol";

interface IKinlend {
    struct Params {
        address loanToken;
        address collateralToken;
        address oracle;
        address irm;
        uint256 lltv;
    }

    function idToMarketParams(bytes32 id) external view returns (Params memory);
    function market(bytes32 id) external view returns (uint128, uint128, uint128, uint128, uint128, uint128);
    function position(bytes32 id, address account) external view returns (uint256 supplyShares, uint128, uint128);
    function accrueInterest(Params calldata params) external;
    function supply(Params calldata params, uint256 assets, uint256 shares, address onBehalf, bytes calldata data)
        external
        returns (uint256, uint256);
    function withdraw(Params calldata params, uint256 assets, uint256 shares, address onBehalf, address receiver)
        external
        returns (uint256, uint256);
}

/// @notice Experimental USDC supply-only adapter for the pinned WHYPE market. It can run on a local fork.
contract KinlendAdapter is IStrategyAdapter, IPartialStrategyAdapter, ReentrancyGuard {
    using SafeERC20 for IERC20;

    error UnsupportedDeployment();
    error InvalidSettlement();
    error InsufficientLiquidity();
    error RewardsUnsupported();

    IKinlend public constant CORE = IKinlend(0x8410eD2fCec62F4B314B15697F9c5e5524763A10);
    bytes32 public constant CORE_HASH = 0x7c8b03a91fc248f7cace1ebd457b817b9d65873f484ba509bb7f670018c42eb4;
    bytes32 public constant MARKET = 0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f;
    address public constant asset = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    uint256 public constant MAXIMUM_DEPOSIT = 100e6;
    mapping(address => uint256) public positionUnits;

    constructor() {
        _verifyCore();
        _params();
    }

    function value(address vault) external view nonReentrantView returns (uint256) {
        _verifyCore();
        return _assetsForShares(positionUnits[vault]);
    }

    function availableLiquidity() external view nonReentrantView returns (uint256) {
        _verifyCore();
        return _availableLiquidity();
    }

    function enter(uint256 assets, uint256 minimumUnits, uint256 deadline) external nonReentrant {
        _verifyCore();
        RiskManager.validateDeadline(deadline);
        if (assets == 0 || assets > MAXIMUM_DEPOSIT || minimumUnits == 0 || positionUnits[msg.sender] != 0) {
            revert InvalidSettlement();
        }
        IERC20 token = IERC20(asset);
        uint256 idle = token.balanceOf(address(this));
        (uint256 sharesBefore,,) = CORE.position(MARKET, address(this));
        token.safeTransferFrom(msg.sender, address(this), assets);
        if (token.balanceOf(address(this)) != idle + assets) revert InvalidSettlement();
        token.forceApprove(address(CORE), assets);
        (uint256 used, uint256 units) = CORE.supply(_params(), assets, 0, address(this), "");
        token.forceApprove(address(CORE), 0);
        (uint256 sharesAfter,,) = CORE.position(MARKET, address(this));
        if (
            used != assets || units < minimumUnits || sharesAfter != sharesBefore + units
                || token.balanceOf(address(this)) != idle
        ) {
            revert InvalidSettlement();
        }
        positionUnits[msg.sender] = units;
    }

    function exit(uint256 minimumAssets, uint256 deadline) external nonReentrant {
        _redeem(positionUnits[msg.sender], minimumAssets, deadline);
    }

    function exitPartial(uint256 units, uint256 minimumAssets, uint256 deadline) external nonReentrant {
        if (units >= positionUnits[msg.sender] || minimumAssets == 0) revert InvalidSettlement();
        _redeem(units, minimumAssets, deadline);
    }

    function claim(uint256, uint256) external pure {
        revert RewardsUnsupported();
    }

    function _redeem(uint256 units, uint256 minimumAssets, uint256 deadline) private {
        _verifyCore();
        RiskManager.validateDeadline(deadline);
        if (units == 0) revert InvalidSettlement();
        IKinlend.Params memory params = _params();
        CORE.accrueInterest(params);
        uint256 expected = _assetsForShares(units);
        if (expected > _availableLiquidity()) revert InsufficientLiquidity();
        if (expected < minimumAssets) revert InvalidSettlement();
        positionUnits[msg.sender] -= units;
        (uint256 sharesBefore,,) = CORE.position(MARKET, address(this));
        uint256 balanceBefore = IERC20(asset).balanceOf(msg.sender);
        (uint256 received, uint256 burned) = CORE.withdraw(params, 0, units, address(this), msg.sender);
        (uint256 sharesAfter,,) = CORE.position(MARKET, address(this));
        if (
            burned != units || sharesAfter != sharesBefore - units || received != expected
                || IERC20(asset).balanceOf(msg.sender) != balanceBefore + received
        ) revert InvalidSettlement();
    }

    function _params() private view returns (IKinlend.Params memory params) {
        params = CORE.idToMarketParams(MARKET);
        if (params.loanToken != asset || keccak256(abi.encode(params)) != MARKET) revert UnsupportedDeployment();
    }

    function _assetsForShares(uint256 units) private view returns (uint256) {
        (uint128 supplied, uint128 supplyShares,,,,) = CORE.market(MARKET);
        // Morpho Blue converts shares with one virtual asset and one million virtual shares.
        return Math.mulDiv(units, uint256(supplied) + 1, uint256(supplyShares) + 1e6);
    }

    function _availableLiquidity() private view returns (uint256) {
        (uint128 supplied,, uint128 borrowed,,,) = CORE.market(MARKET);
        return Math.min(IERC20(asset).balanceOf(address(CORE)), supplied > borrowed ? supplied - borrowed : 0);
    }

    function _verifyCore() private view {
        if (block.chainid != 31337 || address(CORE).codehash != CORE_HASH) revert UnsupportedDeployment();
    }
}
