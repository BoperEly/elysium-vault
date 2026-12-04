// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ForkWrapped, ForkV3Router, ForkERC20} from "./ElysiumFork.t.sol";
import {IKinlendBlue, MarketParams} from "./KinlendFork.t.sol";

interface BorrowVm {
    function chainId(uint256 id) external;
    function deal(address account, uint256 balance) external;
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function expectRevert() external;
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function mockCallRevert(address callee, bytes calldata data, bytes calldata revertData) external;
    function clearMockedCalls() external;
    function snapshotState() external returns (uint256);
    function revertToStateAndDelete(uint256 snapshotId) external returns (bool);
}

interface IKinlendBorrow is IKinlendBlue {
    function supply(MarketParams calldata params, uint256 assets, uint256 shares, address onBehalf, bytes calldata data)
        external
        returns (uint256, uint256);
    function withdraw(MarketParams calldata params, uint256 assets, uint256 shares, address onBehalf, address receiver)
        external
        returns (uint256, uint256);
    function supplyCollateral(MarketParams calldata params, uint256 assets, address onBehalf, bytes calldata data)
        external;
    function borrow(MarketParams calldata params, uint256 assets, uint256 shares, address onBehalf, address receiver)
        external
        returns (uint256, uint256);
    function repay(MarketParams calldata params, uint256 assets, uint256 shares, address onBehalf, bytes calldata data)
        external
        returns (uint256, uint256);
    function withdrawCollateral(MarketParams calldata params, uint256 assets, address onBehalf, address receiver)
        external;
    function position(bytes32 id, address account) external view returns (uint256, uint128, uint128);
    function liquidate(
        MarketParams calldata params,
        address borrower,
        uint256 seizedAssets,
        uint256 repaidShares,
        bytes calldata data
    ) external returns (uint256, uint256);
}

interface IDecimals {
    function decimals() external view returns (uint8);
}

contract KinlendBorrowForkTest {
    BorrowVm private constant vm = BorrowVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IKinlendBorrow private constant core = IKinlendBorrow(0x8410eD2fCec62F4B314B15697F9c5e5524763A10);
    bytes32 private constant market = 0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f;
    address private constant whype = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address private constant usdc = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address private constant router = 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;

    function testForkRiskReducingOperationsWithUnavailableOracle() external {
        require(block.chainid == 99901 && block.number == 14_825_990);
        vm.chainId(31337);
        require(address(core).codehash == 0x7c8b03a91fc248f7cace1ebd457b817b9d65873f484ba509bb7f670018c42eb4);
        MarketParams memory params = core.idToMarketParams(market);
        require(keccak256(abi.encode(params)) == market);
        vm.deal(address(this), 1 ether);
        ForkWrapped(whype).deposit{value: 0.3 ether}();
        require(ForkERC20(whype).approve(router, 0.1 ether));
        ForkV3Router(router)
            .exactInputSingle(ForkV3Router.ExactInputSingleParams(whype, usdc, 500, address(this), 0.1 ether, 1e6, 0));

        bytes memory priceCall = abi.encodeWithSignature("price()");
        vm.mockCallRevert(params.oracle, priceCall, hex"deadbeef");
        require(ForkERC20(whype).approve(address(core), 0.15 ether));
        core.supplyCollateral(params, 0.15 ether, address(this), "");
        core.withdrawCollateral(params, 0.01 ether, address(this), address(this));
        vm.clearMockedCalls();
        core.borrow(params, 1e6, 0, address(this), address(this));

        vm.mockCallRevert(params.oracle, priceCall, hex"deadbeef");
        require(ForkERC20(whype).approve(address(core), 0.05 ether));
        core.supplyCollateral(params, 0.05 ether, address(this), "");
        vm.expectRevert();
        core.withdrawCollateral(params, 0.01 ether, address(this), address(this));
        require(ForkERC20(usdc).approve(address(core), 200_000));
        (uint256 repaid, uint256 closedShares) = core.repay(params, 200_000, 0, address(this), "");
        (, uint128 remainingShares, uint128 collateral) = core.position(market, address(this));
        require(repaid == 200_000 && closedShares > 0 && remainingShares > 0 && collateral == 0.19 ether);
        _repay(params, remainingShares, 800_000);
        core.withdrawCollateral(params, collateral, address(this), address(this));
        (, remainingShares, collateral) = core.position(market, address(this));
        require(remainingShares == 0 && collateral == 0);
    }

    function testForkNativeCollateralBorrowRepayAndRecover() external {
        require(block.chainid == 99901 && block.number == 14_825_990);
        vm.chainId(31337);
        require(address(core).codehash == 0x7c8b03a91fc248f7cace1ebd457b817b9d65873f484ba509bb7f670018c42eb4);
        MarketParams memory params = core.idToMarketParams(market);
        require(keccak256(abi.encode(params)) == market && params.collateralToken == whype && params.loanToken == usdc);
        require(IDecimals(whype).decimals() == 18 && IDecimals(usdc).decimals() == 6);
        vm.deal(address(this), 1 ether);
        ForkWrapped(whype).deposit{value: 0.3 ether}();
        require(ForkERC20(whype).approve(router, 0.1 ether));
        ForkV3Router(router)
            .exactInputSingle(ForkV3Router.ExactInputSingleParams(whype, usdc, 500, address(this), 0.1 ether, 1e6, 0));

        _supplyAndRedeem(params);

        require(ForkERC20(whype).approve(address(core), 0.15 ether));
        core.supplyCollateral(params, 0.15 ether, address(this), "");
        uint256 beforeBorrow = ForkERC20(usdc).balanceOf(address(this));
        (uint256 assets, uint256 debtShares) = core.borrow(params, 1e6, 0, address(this), address(this));
        require(assets == 1e6 && debtShares > 0 && ForkERC20(usdc).balanceOf(address(this)) == beforeBorrow + assets);

        require(ForkERC20(whype).approve(address(core), 0.05 ether));
        core.supplyCollateral(params, 0.05 ether, address(this), "");
        (, uint128 positionShares, uint128 collateral) = core.position(market, address(this));
        require(positionShares == debtShares && collateral == 0.2 ether);
        vm.expectRevert();
        vm.prank(address(0xBEEF));
        core.withdrawCollateral(params, 0.01 ether, address(this), address(0xBEEF));
        vm.expectRevert();
        core.withdrawCollateral(params, 0.2 ether, address(this), address(this));
        require(ForkERC20(usdc).approve(address(core), assets));
        vm.expectRevert();
        core.liquidate(params, address(this), 0, debtShares / 2, "");
        _checkPriceShock(params, debtShares);

        _repay(params, debtShares, assets);

        core.withdrawCollateral(params, 0.2 ether, address(this), address(this));
        (, positionShares, collateral) = core.position(market, address(this));
        require(positionShares == 0 && collateral == 0 && ForkERC20(whype).balanceOf(address(this)) == 0.2 ether);
    }

    function _supplyAndRedeem(MarketParams memory params) private {
        require(ForkERC20(usdc).approve(address(core), 1e6));
        (, uint256 lendingShares) = core.supply(params, 1e6, 0, address(this), "");
        (uint256 supplied,,) = core.position(market, address(this));
        require(lendingShares != 0 && lendingShares == supplied);
        uint256 beforeRedemption = ForkERC20(usdc).balanceOf(address(this));
        (uint256 redeemed, uint256 burned) = core.withdraw(params, 0, lendingShares, address(this), address(this));
        (supplied,,) = core.position(market, address(this));
        require(burned == lendingShares && supplied == 0 && redeemed >= 999_999);
        require(ForkERC20(usdc).balanceOf(address(this)) == beforeRedemption + redeemed);
    }

    function _repay(MarketParams memory params, uint256 debtShares, uint256 assets) private {
        vm.warp(block.timestamp + 1 hours);
        core.accrueInterest(params);
        (,, uint128 totalDebt, uint128 totalShares,,) = core.market(market);
        uint256 denominator = uint256(totalShares) + 1_000_000;
        uint256 repayment = (debtShares * (uint256(totalDebt) + 1) + denominator - 1) / denominator;
        require(repayment >= assets && ForkERC20(usdc).approve(address(core), repayment));
        (uint256 repaid, uint256 closedShares) = core.repay(params, 0, debtShares, address(this), "");
        require(repaid == repayment && closedShares == debtShares);
    }

    function _checkPriceShock(MarketParams memory params, uint256 debtShares) private {
        uint256 snapshot = vm.snapshotState();
        // This price change is injected only in the disposable fork to exercise Kinlend's liquidation branch.
        vm.mockCall(params.oracle, abi.encodeWithSignature("price()"), abi.encode(uint256(1e24)));
        (uint256 seized, uint256 repaid) = core.liquidate(params, address(this), 0, debtShares / 10, "");
        (, uint128 remainingDebt, uint128 remainingCollateral) = core.position(market, address(this));
        require(seized > 0 && repaid > 0 && remainingDebt < debtShares && remainingCollateral < 0.2 ether);
        vm.clearMockedCalls();
        require(vm.revertToStateAndDelete(snapshot));
    }
}
