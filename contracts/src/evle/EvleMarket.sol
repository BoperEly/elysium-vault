// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev A separately reviewed verifier must authenticate two independent WHYPE/USDC sources,
/// enforce sequencer health, and report stressed executable liquidation depth after slippage.
interface IEvleRiskSource {
    function pair() external view returns (address collateral, address loan);
    function prices()
        external
        view
        returns (uint256 primary, uint256 secondary, uint256 primaryTime, uint256 secondaryTime);
    function liquidationDepth() external view returns (uint256 exitUSDC, uint256 observedAt);
}

contract EvleMarket is ReentrancyGuard {
    using SafeERC20 for IERC20;

    error Unauthorized();
    error InvalidAmount();
    error Closed();
    error LiquidityLimit();
    error RiskUnavailable();
    error NotLiquidatable();
    error SettlementMismatch();

    address public constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address public constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    uint256 public constant VIRTUAL_RESERVE = 10_000e6;
    uint256 public constant SUPPLY_CAP = 10_000e6;
    uint256 public constant MARKET_DEBT_CAP = 250e6;
    uint256 public constant ACCOUNT_DEBT_CAP = 25e6;
    uint256 public constant MINIMUM_DEBT = 1e6;
    uint256 public constant MAX_UTILIZATION_BPS = 7_000;
    uint256 public constant BORROW_LTV_BPS = 5_000;
    uint256 public constant LIQUIDATION_LTV_BPS = 6_500;
    uint256 public constant LIQUIDATION_BONUS_BPS = 500;
    uint256 public constant FEE_BPS = 1_000;
    uint256 public constant MAX_DEVIATION_BPS = 200;
    uint256 public constant MAX_OBSERVATION_AGE = 5 minutes;
    uint256 private constant BPS = 10_000;
    uint256 private constant PRICE_SCALE = 1e30;
    uint256 private constant SHARE_SCALE = 1e12;
    uint256 private constant RATE_DENOMINATOR = 365 days * BPS;

    address public immutable administrator;
    IEvleRiskSource public riskSource;
    bytes32 public riskSourceHash;
    bool public supplyOpen;
    bool public borrowingOpen;

    // Cash includes collected protocol fees and excludes unsolicited transfers.
    uint256 public cash;
    uint256 public feeCash;
    uint256 public totalDebt;
    uint256 public totalPrincipal;
    uint256 public totalDebtShares;
    uint256 public totalSupplyShares;
    uint256 public realizedBadDebt;
    uint256 public cumulativeInterestPaid;
    uint256 public protocolRevenue;
    uint256 public lastAccrual;
    uint256 private interestRemainder;
    mapping(address => uint256) public supplyShares;

    struct Position {
        uint256 collateral;
        uint256 debtShares;
        uint256 principal;
    }

    mapping(address => Position) public positions;

    event EntryChanged(bool supplyOpen, bool borrowingOpen);
    event RiskSourceSet(address indexed source, bytes32 runtime);
    event Supplied(address indexed account, uint256 assets, uint256 shares);
    event Withdrawn(address indexed account, uint256 assets, uint256 shares);
    event CollateralChanged(address indexed account, uint256 amount, bool added);
    event Borrowed(address indexed account, uint256 assets, uint256 shares);
    event Repaid(address indexed account, address indexed payer, uint256 assets, uint256 interest);
    event Liquidated(
        address indexed account, address indexed liquidator, uint256 assets, uint256 collateral, uint256 loss
    );
    event RevenueCollected(uint256 assets);
    event CashWrittenDown(uint256 assets);

    constructor(address admin) {
        if (
            (block.chainid != 99901 && block.chainid != 31337) || admin == address(0) || USDC.code.length == 0
                || WHYPE.code.length == 0 || IERC20Metadata(USDC).decimals() != 6
                || IERC20Metadata(WHYPE).decimals() != 18
        ) revert Unauthorized();
        administrator = admin;
        lastAccrual = block.timestamp;
    }

    modifier onlyAdmin() {
        if (msg.sender != administrator) revert Unauthorized();
        _;
    }

    // One-time binding. A changed oracle runtime cannot start or liquidate a position.
    function configureRisk(IEvleRiskSource source, bytes32 expectedHash) external onlyAdmin {
        address target = address(source);
        if (
            address(riskSource) != address(0) || totalSupplyShares != 0 || target.code.length == 0
                || target.codehash != expectedHash
        ) {
            revert RiskUnavailable();
        }
        (address collateralAsset, address loanAsset) = source.pair();
        if (collateralAsset != WHYPE || loanAsset != USDC) revert RiskUnavailable();
        riskSource = source;
        riskSourceHash = expectedHash;
        emit RiskSourceSet(target, expectedHash);
    }

    function setEntry(bool supplyEnabled, bool borrowEnabled) external onlyAdmin {
        if (borrowEnabled) {
            (, uint256 depth) = _risk();
            if (depth < MINIMUM_DEBT) revert RiskUnavailable();
        }
        supplyOpen = supplyEnabled;
        borrowingOpen = borrowEnabled;
        emit EntryChanged(supplyEnabled, borrowEnabled);
    }

    function availableCash() public view returns (uint256) {
        return Math.min(cash - feeCash, IERC20(USDC).balanceOf(address(this)));
    }

    function rateBps(uint256 lenderCash, uint256 outstandingDebt) public pure returns (uint256) {
        uint256 total = lenderCash + outstandingDebt;
        uint256 actual = total == 0 ? 0 : Math.mulDiv(outstandingDebt, BPS, total);
        uint256 blended = Math.mulDiv(outstandingDebt, BPS, total + VIRTUAL_RESERVE);
        uint256 scarcity = actual > MAX_UTILIZATION_BPS ? (actual - MAX_UTILIZATION_BPS) * 4_000 / 3_000 : 0;
        return 200 + actual * 1_800 / BPS + blended * 800 / BPS + scarcity;
    }

    function _interest() private view returns (uint256 interest, uint256 remainder) {
        if (totalDebt == 0) return (0, 0);
        uint256 factor = rateBps(availableCash(), totalDebt) * (block.timestamp - lastAccrual);
        interest = Math.mulDiv(totalDebt, factor, RATE_DENOMINATOR);
        uint256 fractional = mulmod(totalDebt, factor, RATE_DENOMINATOR) + interestRemainder;
        return (interest + fractional / RATE_DENOMINATOR, fractional % RATE_DENOMINATOR);
    }

    function accrue() public {
        (uint256 interest, uint256 remainder) = _interest();
        totalDebt += interest;
        interestRemainder = remainder;
        lastAccrual = block.timestamp;
        uint256 held = IERC20(USDC).balanceOf(address(this));
        if (held < cash) {
            uint256 loss = cash - held;
            feeCash -= Math.min(loss, feeCash);
            cash = held;
            emit CashWrittenDown(loss);
        }
    }

    function _pendingFee(uint256 debtAssets) private view returns (uint256) {
        return Math.mulDiv(_unpaidInterest(debtAssets), FEE_BPS, BPS);
    }

    function _unpaidInterest(uint256 debtAssets) private view returns (uint256) {
        return debtAssets > totalPrincipal ? debtAssets - totalPrincipal : 0;
    }

    function _assets(uint256 debtAssets) private view returns (uint256) {
        return availableCash() + debtAssets - _pendingFee(debtAssets);
    }

    function viewDebt() public view returns (uint256) {
        (uint256 interest,) = _interest();
        return totalDebt + interest;
    }

    function totalAssets() public view returns (uint256) {
        return _assets(viewDebt());
    }

    function previewSupply(uint256 assets) public view returns (uint256) {
        if (totalSupplyShares == 0) return assets * SHARE_SCALE;
        uint256 managed = totalAssets();
        return managed == 0 ? 0 : Math.mulDiv(assets, totalSupplyShares, managed);
    }

    function previewWithdraw(uint256 shares) public view returns (uint256) {
        return totalSupplyShares == 0 ? 0 : Math.mulDiv(shares, totalAssets(), totalSupplyShares);
    }

    function _debtForShares(uint256 shares, uint256 debtAssets) private view returns (uint256) {
        return shares == 0 ? 0 : Math.mulDiv(shares, debtAssets, totalDebtShares, Math.Rounding.Ceil);
    }

    function debtOf(address account) public view returns (uint256) {
        return _debtForShares(positions[account].debtShares, viewDebt());
    }

    function riskLimits(address account) external view returns (uint256 price, uint256 borrowable, uint256 depth) {
        if (!borrowingOpen) return (0, 0, 0);
        (price, depth) = _risk();
        uint256 debt = viewDebt();
        uint256 accountDebt = _debtForShares(positions[account].debtShares, debt);
        uint256 marketLimit =
            Math.min(MARKET_DEBT_CAP, Math.min(depth, Math.mulDiv(availableCash() + debt, MAX_UTILIZATION_BPS, BPS)));
        uint256 accountLimit =
            Math.min(ACCOUNT_DEBT_CAP, _capacity(positions[account].collateral, price, BORROW_LTV_BPS));
        uint256 marketRoom = marketLimit > debt ? marketLimit - debt : 0;
        uint256 accountRoom = accountLimit > accountDebt ? accountLimit - accountDebt : 0;
        borrowable = Math.min(availableCash(), Math.min(marketRoom, accountRoom));
    }

    function supply(uint256 assets, uint256 minShares) external nonReentrant returns (uint256 shares) {
        if (!supplyOpen) revert Closed();
        accrue();
        if (assets == 0 || minShares == 0 || _assets(totalDebt) + assets > SUPPLY_CAP) revert InvalidAmount();
        // An exhausted position must be burned before new principal can enter.
        shares = previewSupply(assets);
        if (shares < minShares) revert InvalidAmount();
        supplyShares[msg.sender] += shares;
        totalSupplyShares += shares;
        _pull(USDC, msg.sender, assets);
        cash += assets;
        emit Supplied(msg.sender, assets, shares);
    }

    function withdraw(uint256 shares, uint256 minAssets) external nonReentrant returns (uint256 assets) {
        accrue();
        if (shares == 0 || shares > supplyShares[msg.sender] || minAssets == 0) revert InvalidAmount();
        assets = previewWithdraw(shares);
        if (assets < minAssets || assets > availableCash()) revert LiquidityLimit();
        supplyShares[msg.sender] -= shares;
        totalSupplyShares -= shares;
        cash -= assets;
        _push(USDC, msg.sender, assets);
        emit Withdrawn(msg.sender, assets, shares);
    }

    function burnWorthlessShares() external nonReentrant {
        accrue();
        if (_assets(totalDebt) != 0 || supplyShares[msg.sender] == 0) revert InvalidAmount();
        totalSupplyShares -= supplyShares[msg.sender];
        delete supplyShares[msg.sender];
    }

    function depositCollateral(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        positions[msg.sender].collateral += amount;
        _pull(WHYPE, msg.sender, amount);
        emit CollateralChanged(msg.sender, amount, true);
    }

    function withdrawCollateral(uint256 amount) external nonReentrant {
        accrue();
        Position storage p = positions[msg.sender];
        if (amount == 0 || amount > p.collateral) revert InvalidAmount();
        p.collateral -= amount;
        if (p.debtShares != 0) {
            if (!borrowingOpen) revert Closed();
            (uint256 price, uint256 depth) = _risk();
            if (
                depth < totalDebt
                    || _debtForShares(p.debtShares, totalDebt) > _capacity(p.collateral, price, BORROW_LTV_BPS)
            ) {
                revert LiquidityLimit();
            }
        }
        _push(WHYPE, msg.sender, amount);
        emit CollateralChanged(msg.sender, amount, false);
    }

    function _price() private view returns (uint256 price) {
        if (address(riskSource) == address(0) || address(riskSource).codehash != riskSourceHash) {
            revert RiskUnavailable();
        }
        (uint256 primary, uint256 secondary, uint256 primaryTime, uint256 secondaryTime) = riskSource.prices();
        if (
            primary == 0 || secondary == 0 || primary > 1e24 || secondary > 1e24 || primaryTime > block.timestamp
                || secondaryTime > block.timestamp || block.timestamp - primaryTime > MAX_OBSERVATION_AGE
                || block.timestamp - secondaryTime > MAX_OBSERVATION_AGE
        ) revert RiskUnavailable();
        price = Math.min(primary, secondary);
        if (Math.mulDiv(Math.max(primary, secondary) - price, BPS, price, Math.Rounding.Ceil) > MAX_DEVIATION_BPS) {
            revert RiskUnavailable();
        }
    }

    function _risk() private view returns (uint256 price, uint256 depth) {
        price = _price();
        uint256 observedAt;
        (depth, observedAt) = riskSource.liquidationDepth();
        if (observedAt > block.timestamp || block.timestamp - observedAt > MAX_OBSERVATION_AGE) {
            revert RiskUnavailable();
        }
    }

    function _capacity(uint256 collateral, uint256 price, uint256 ltv) private pure returns (uint256) {
        return Math.mulDiv(Math.mulDiv(collateral, price, PRICE_SCALE), ltv, BPS);
    }

    function borrow(uint256 assets, uint256 maxDebtShares) external nonReentrant {
        if (!borrowingOpen) revert Closed();
        accrue();
        if (assets == 0 || assets > availableCash()) revert InvalidAmount();
        (uint256 price, uint256 depth) = _risk();
        uint256 debtAfter = totalDebt + assets;
        if (
            debtAfter > MARKET_DEBT_CAP || debtAfter > depth
                || debtAfter > Math.mulDiv(availableCash() + totalDebt, MAX_UTILIZATION_BPS, BPS)
        ) revert LiquidityLimit();
        Position storage p = positions[msg.sender];
        uint256 shares = totalDebtShares == 0
            ? assets * SHARE_SCALE
            : Math.mulDiv(assets, totalDebtShares, totalDebt, Math.Rounding.Ceil);
        if (shares > maxDebtShares) revert InvalidAmount();
        totalDebt = debtAfter;
        totalDebtShares += shares;
        p.debtShares += shares;
        uint256 accountDebt = _debtForShares(p.debtShares, totalDebt);
        if (
            accountDebt < MINIMUM_DEBT || accountDebt > ACCOUNT_DEBT_CAP
                || accountDebt > _capacity(p.collateral, price, BORROW_LTV_BPS)
        ) revert LiquidityLimit();
        p.principal += assets;
        totalPrincipal += assets;
        cash -= assets;
        _push(USDC, msg.sender, assets);
        emit Borrowed(msg.sender, assets, shares);
    }

    function previewBorrowShares(uint256 assets) external view returns (uint256) {
        return totalDebtShares == 0
            ? assets * SHARE_SCALE
            : Math.mulDiv(assets, totalDebtShares, viewDebt(), Math.Rounding.Ceil);
    }

    function _repayShares(uint256 assets, Position storage p, uint256 owed) private view returns (uint256) {
        return assets >= owed ? p.debtShares : Math.mulDiv(assets, totalDebtShares, totalDebt);
    }

    function repay(address account, uint256 maxAssets) external nonReentrant returns (uint256 paid) {
        accrue();
        Position storage p = positions[account];
        uint256 owed = _debtForShares(p.debtShares, totalDebt);
        uint256 shares = _repayShares(maxAssets, p, owed);
        if (shares == 0) revert InvalidAmount();
        paid = _debtForShares(shares, totalDebt);
        uint256 interest = _settle(p, shares, paid, paid, owed);
        emit Repaid(account, msg.sender, paid, interest);
    }

    function _settle(Position storage p, uint256 shares, uint256 extinguished, uint256 paid, uint256 owed)
        private
        returns (uint256 interest)
    {
        uint256 accrued = owed > p.principal ? owed - p.principal : 0;
        // Rounded-up individual debt can add a unit not reflected in aggregate accrued interest.
        // Recognize fees only on cash repayment of interest recorded by both ledgers.
        interest = Math.min(Math.min(paid, accrued), _unpaidInterest(totalDebt));
        uint256 principalPaid = Math.min(p.principal, paid - interest);
        p.debtShares -= shares;
        totalDebtShares -= shares;
        totalDebt -= extinguished;
        if (p.debtShares == 0) principalPaid = p.principal;
        p.principal -= principalPaid;
        totalPrincipal -= principalPaid;
        if (totalDebtShares == 0) interestRemainder = 0;
        if (paid != 0) {
            _pull(USDC, msg.sender, paid);
            cash += paid;
        }
        cumulativeInterestPaid += interest;
        uint256 nextRevenue = Math.mulDiv(cumulativeInterestPaid, FEE_BPS, BPS);
        feeCash += nextRevenue - protocolRevenue;
        protocolRevenue = nextRevenue;
    }

    function liquidate(address account, uint256 maxAssets, uint256 minCollateral)
        external
        nonReentrant
        returns (uint256 paid, uint256 seized)
    {
        accrue();
        uint256 price = _price();
        Position storage p = positions[account];
        uint256 owed = _debtForShares(p.debtShares, totalDebt);
        if (owed == 0 || owed <= _capacity(p.collateral, price, LIQUIDATION_LTV_BPS)) revert NotLiquidatable();
        uint256 recoverable = Math.mulDiv(p.collateral, price * BPS, PRICE_SCALE * (BPS + LIQUIDATION_BONUS_BPS));
        uint256 shares;
        uint256 extinguished;
        if (recoverable < owed && maxAssets >= recoverable) {
            shares = p.debtShares;
            extinguished = owed;
            paid = recoverable;
            seized = p.collateral;
        } else {
            shares = _repayShares(maxAssets, p, owed);
            if (shares == 0) revert InvalidAmount();
            paid = _debtForShares(shares, totalDebt);
            extinguished = paid;
            seized = Math.mulDiv(paid, PRICE_SCALE * (BPS + LIQUIDATION_BONUS_BPS), price * BPS);
            if (seized == 0 || seized > p.collateral || (shares < p.debtShares && paid >= recoverable)) {
                revert LiquidityLimit();
            }
            if (shares < p.debtShares && seized > Math.mulDiv(p.collateral, paid, owed)) revert LiquidityLimit();
        }
        if (seized < minCollateral) revert LiquidityLimit();
        p.collateral -= seized;
        _settle(p, shares, extinguished, paid, owed);
        uint256 loss = extinguished - paid;
        realizedBadDebt += loss;
        feeCash -= Math.min(loss, feeCash);
        if (seized != 0) _push(WHYPE, msg.sender, seized);
        emit Liquidated(account, msg.sender, paid, seized, loss);
    }

    function collectRevenue(uint256 amount) external onlyAdmin nonReentrant {
        accrue();
        if (amount == 0 || amount > feeCash) revert InvalidAmount();
        feeCash -= amount;
        cash -= amount;
        _push(USDC, administrator, amount);
        emit RevenueCollected(amount);
    }

    function _pull(address asset, address from, uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(from, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert SettlementMismatch();
    }

    function _push(address asset, address to, uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(address(this));
        uint256 beforeRecipient = token.balanceOf(to);
        token.safeTransfer(to, amount);
        if (token.balanceOf(address(this)) + amount != beforeBalance || token.balanceOf(to) != beforeRecipient + amount)
        {
            revert SettlementMismatch();
        }
    }
}
