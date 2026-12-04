// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {EvleMarket, IEvleRiskSource} from "../src/evle/EvleMarket.sol";
import {
    EvleRiskPolicy,
    IEvleQuoteFeed,
    IEvleLiquidationDepth,
    IEvleSequencerGate
} from "../src/evle/EvleOracleAdapters.sol";

interface EvleVm {
    function etch(address target, bytes calldata code) external;
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes4 reason) external;
}

contract EvleAssetFixture is ERC20 {
    uint8 private immutable denomination;

    constructor(uint8 digits) ERC20("Test asset", "TEST") {
        denomination = digits;
    }

    function decimals() public view override returns (uint8) {
        return denomination;
    }

    function mint(address account, uint256 amount) external {
        _mint(account, amount);
    }

    function confiscate(address account, uint256 amount) external {
        _burn(account, amount);
    }
}

contract EvleRiskFixture is IEvleRiskSource, IEvleQuoteFeed, IEvleLiquidationDepth, IEvleSequencerGate {
    address private immutable collateral;
    address private immutable loan;
    uint256 private p;
    uint256 private q;
    uint256 private time;
    uint256 private depth;
    uint256 private depthTime;

    constructor(address collateral_, address loan_) {
        collateral = collateral_;
        loan = loan_;
    }

    function pair()
        external
        view
        override(IEvleRiskSource, IEvleQuoteFeed, IEvleLiquidationDepth)
        returns (address, address)
    {
        return (collateral, loan);
    }

    function set(uint256 p_, uint256 q_, uint256 time_, uint256 depth_, uint256 depthTime_) external {
        (p, q, time, depth, depthTime) = (p_, q_, time_, depth_, depthTime_);
    }

    function prices() external view returns (uint256, uint256, uint256, uint256) {
        return (p, q, time, time);
    }

    function liquidationDepth() external view returns (uint256, uint256) {
        return (depth, depthTime);
    }

    function quote() external view returns (uint256, uint256) {
        return (p, time);
    }

    function stressedProceeds() external view returns (uint256, uint256) {
        return (depth, depthTime);
    }

    function status() external view returns (bool, uint256) {
        return (p != 0, time);
    }
}

contract EvleMarketTest {
    EvleVm private constant vm = EvleVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address private constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address private constant borrower = address(0xB01);

    EvleMarket private market;
    EvleRiskFixture private source;
    EvleAssetFixture private constant stable = EvleAssetFixture(USDC);
    EvleAssetFixture private constant wrapped = EvleAssetFixture(WHYPE);

    function setUp() public {
        vm.etch(USDC, address(new EvleAssetFixture(6)).code);
        vm.etch(WHYPE, address(new EvleAssetFixture(18)).code);
        market = new EvleMarket(address(this));
        source = new EvleRiskFixture(WHYPE, USDC);
        stable.mint(address(this), 1_000e6);
        stable.approve(address(market), type(uint256).max);
        stable.mint(borrower, 100e6);
        vm.prank(borrower);
        stable.approve(address(market), type(uint256).max);
        wrapped.mint(borrower, 1 ether);
        vm.prank(borrower);
        wrapped.approve(address(market), 1 ether);
    }

    function _open(uint256 supply) private {
        source.set(100e18, 100e18, block.timestamp, 500e6, block.timestamp);
        market.configureRisk(source, address(source).codehash);
        market.setEntry(true, true);
        if (supply > 0) market.supply(supply, market.previewSupply(supply));
        vm.prank(borrower);
        market.depositCollateral(1 ether);
    }

    function _borrow(uint256 amount) private {
        uint256 shares = market.previewBorrowShares(amount);
        vm.prank(borrower);
        market.borrow(amount, shares);
    }

    function testRiskPolicyEnforcesLiveDepthBelowMarketCapAndFailsClosed() external {
        vm.warp(1 hours);
        EvleRiskFixture secondary = new EvleRiskFixture(WHYPE, USDC);
        EvleRiskFixture depth = new EvleRiskFixture(WHYPE, USDC);
        EvleRiskFixture sequencer = new EvleRiskFixture(WHYPE, USDC);
        uint256 now_ = block.timestamp;
        source.set(100e18, 0, now_, 0, 0);
        secondary.set(100e18, 0, now_, 0, 0);
        sequencer.set(1, 0, now_, 0, 0);
        depth.set(0, 0, 0, 26_250_000, now_);

        EvleRiskPolicy policy = new EvleRiskPolicy(source, secondary, depth, sequencer, 20e6);
        market.configureRisk(policy, address(policy).codehash);
        market.setEntry(true, true);
        market.supply(100e6, market.previewSupply(100e6));
        vm.prank(borrower);
        market.depositCollateral(1 ether);
        (, uint256 limit,) = market.riskLimits(borrower);
        require(limit == 20e6);

        depth.set(0, 0, 0, 10_500_001, now_);
        uint256 shares = market.previewBorrowShares(10e6 + 1);
        vm.prank(borrower);
        vm.expectRevert(EvleMarket.LiquidityLimit.selector);
        market.borrow(10e6 + 1, shares);
        _borrow(10e6);

        depth.set(0, 0, 0, 26_250_000, now_ - 301);
        vm.expectRevert(EvleRiskPolicy.InvalidSource.selector);
        market.riskLimits(borrower);
        sequencer.set(0, 0, now_, 0, 0);
        vm.expectRevert(EvleRiskPolicy.InvalidSource.selector);
        policy.prices();
        market.repay(borrower, 10e6);
        require(market.debtOf(borrower) == 0);
    }

    function testZeroReserveDonationAndPausedWithdrawal() external {
        require(market.totalAssets() == 0 && market.availableCash() == 0);
        vm.expectRevert(EvleMarket.RiskUnavailable.selector);
        market.setEntry(true, true);
        _open(0);
        stable.transfer(address(market), 9e6);
        require(market.totalAssets() == 0 && market.availableCash() == 0);
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.borrow(1e6, type(uint256).max);
        market.supply(1e6, market.previewSupply(1e6));
        uint256 shares = market.supplyShares(address(this));
        require(shares == 1e18);
        vm.prank(borrower);
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.withdraw(shares, 1);
        market.setEntry(false, false);
        market.withdraw(shares, 1e6);
        require(market.totalAssets() == 0 && stable.balanceOf(address(market)) == 9e6);
    }

    function testRealCashUtilizationAndDualPriceChecks() external {
        _open(10e6);
        uint256 shares = market.previewBorrowShares(7e6 + 1);
        vm.prank(borrower);
        vm.expectRevert(EvleMarket.LiquidityLimit.selector);
        market.borrow(7e6 + 1, shares);
        source.set(100e18, 90e18, block.timestamp, 500e6, block.timestamp);
        vm.prank(borrower);
        vm.expectRevert(EvleMarket.RiskUnavailable.selector);
        market.borrow(7e6, shares);
        source.set(100e18, 100e18, block.timestamp, 6e6, block.timestamp);
        vm.prank(borrower);
        vm.expectRevert(EvleMarket.LiquidityLimit.selector);
        market.borrow(7e6, shares);
        source.set(100e18, 100e18, block.timestamp, 500e6, block.timestamp);
        _borrow(7e6);
        require(market.availableCash() == 3e6 && market.debtOf(borrower) == 7e6);
        require(market.rateBps(3e6, 7e6) > market.rateBps(10_000e6, 7e6));
        uint256 ownedShares = market.supplyShares(address(this));
        vm.expectRevert(EvleMarket.LiquidityLimit.selector);
        market.withdraw(ownedShares, 1);
    }

    function testReceivableInterestOnlyBecomesRevenueAfterRepayment() external {
        _open(20e6);
        _borrow(10e6);
        vm.warp(block.timestamp + 35 days);
        market.accrue();
        uint256 interest = market.debtOf(borrower) - 10e6;
        require(interest > 0 && market.feeCash() == 0);
        uint256 beforeAssets = market.totalAssets();
        market.repay(borrower, 2e6);
        require(market.feeCash() == interest / 10);
        require(market.totalAssets() == beforeAssets);
        market.setEntry(false, false);
        market.repay(borrower, market.debtOf(borrower));
        vm.prank(borrower);
        market.withdrawCollateral(1 ether);
        market.collectRevenue(interest / 10);
        require(market.totalDebt() == 0 && market.feeCash() == 0 && market.totalAssets() == beforeAssets);
    }

    function testLiquidationClearsBadDebtWithFreshPriceEvenWhenDepthIsStale() external {
        _open(100e6);
        _borrow(25e6);
        vm.warp(block.timestamp + 301);
        vm.expectRevert(EvleMarket.RiskUnavailable.selector);
        market.liquidate(borrower, 25e6, 1);
        source.set(10e18, 10e18, block.timestamp, 0, 0);
        uint256 owed = market.debtOf(borrower);
        (uint256 paid, uint256 seized) = market.liquidate(borrower, owed, 1 ether);
        require(seized == 1 ether && paid < owed && market.realizedBadDebt() == owed - paid);
        require(market.debtOf(borrower) == 0 && market.totalAssets() == 75e6 + paid);
    }

    function testFuzzDonationsCannotChangeShareValue(uint96 seed) external {
        uint256 donation = uint256(seed) % 70e6;
        market.setEntry(true, false);
        market.supply(1e6, 1);
        stable.transfer(address(market), donation);
        require(market.totalAssets() == 1e6 && market.previewSupply(1e6) == market.supplyShares(address(this)));
    }

    function testCashDeficitCannotDiluteNewDepositAndWorthlessSharesCanBeBurned() external {
        market.setEntry(true, false);
        market.supply(20e6, 1);
        stable.confiscate(address(market), 20e6);
        require(market.totalAssets() == 0 && market.availableCash() == 0);
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.supply(1e6, 1);
        market.burnWorthlessShares();
        market.supply(1e6, 1);
        require(market.totalAssets() == 1e6 && market.supplyShares(address(this)) == 1e18);
    }

    function testAdminCannotBindRiskAfterAcceptingLenderFunds() external {
        market.setEntry(true, false);
        market.supply(1e6, 1);
        vm.expectRevert(EvleMarket.RiskUnavailable.selector);
        market.configureRisk(source, address(source).codehash);
        market.withdraw(market.supplyShares(address(this)), 1e6);
        market.configureRisk(source, address(source).codehash);
        vm.expectRevert(EvleMarket.RiskUnavailable.selector);
        market.configureRisk(source, address(source).codehash);
    }

    function testAdministratorCanClaimOnlyPaidFeesAndCannotWithdrawAnotherLendersPrincipal() external {
        _open(0);
        address lender = address(0x1EAD);
        stable.mint(lender, 100e6);
        vm.prank(lender);
        stable.approve(address(market), 100e6);
        vm.prank(lender);
        market.supply(100e6, 1);
        uint256 lenderShares = market.supplyShares(lender);
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.withdraw(lenderShares, 1);
        _borrow(25e6);
        vm.warp(block.timestamp + 30 days);
        market.accrue();
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.collectRevenue(1);
        market.setEntry(false, false);
        uint256 owed = market.debtOf(borrower);
        vm.prank(borrower);
        market.repay(borrower, owed);
        uint256 earned = market.feeCash();
        require(earned > 0 && earned == (owed - 25e6) / 10);
        uint256 entitlement = market.previewWithdraw(lenderShares);
        vm.expectRevert(EvleMarket.InvalidAmount.selector);
        market.collectRevenue(earned + 1);
        vm.prank(lender);
        vm.expectRevert(EvleMarket.Unauthorized.selector);
        market.collectRevenue(earned);
        uint256 administratorBalance = stable.balanceOf(address(this));
        market.collectRevenue(earned);
        require(stable.balanceOf(address(this)) == administratorBalance + earned);
        require(market.previewWithdraw(lenderShares) == entitlement && market.availableCash() == entitlement);
        vm.prank(lender);
        market.withdraw(lenderShares, entitlement);
        require(stable.balanceOf(lender) == entitlement && market.feeCash() == 0 && market.cash() == 0);
    }
}
