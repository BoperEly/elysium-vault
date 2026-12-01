// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC4626Adapter} from "../src/adapters/ERC4626Adapter.sol";
import {TestAsset, Vm} from "./Vault.t.sol";

contract Test4626 is ERC4626 {
    bool public illiquid;
    constructor(IERC20 token) ERC20("Test shares", "TEST") ERC4626(token) {}

    function setIlliquid(bool value) external {
        illiquid = value;
    }

    function maxRedeem(address account) public view override returns (uint256) {
        return illiquid ? 0 : super.maxRedeem(account);
    }
}

contract ERC4626AdapterTest {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant FIRST = address(0x1111);
    address private constant SECOND = address(0x2222);
    TestAsset private token;
    Test4626 private market;
    ERC4626Adapter private adapter;

    function setUp() external {
        token = new TestAsset("TEST");
        market = new Test4626(token);
        adapter = new ERC4626Adapter(market);
        token.mint(FIRST, 100 ether);
        token.mint(SECOND, 200 ether);
        _enter(FIRST, 100 ether);
        _enter(SECOND, 200 ether);
    }

    function testShareIsolationAndRewardAccounting() external {
        require(adapter.positionUnits(FIRST) == 100 ether && adapter.positionUnits(SECOND) == 200 ether);
        require(token.allowance(address(adapter), address(market)) == 0);
        token.mint(address(market), 30 ether);
        require(adapter.value(FIRST) >= 109 ether);
        vm.expectRevert(ERC4626Adapter.RewardsUnsupported.selector);
        adapter.claim(0, block.timestamp);
        vm.expectRevert(ERC4626Adapter.InvalidPosition.selector);
        adapter.exit(0, block.timestamp);
        vm.prank(FIRST);
        adapter.exit(109 ether, block.timestamp);
        require(token.balanceOf(FIRST) >= 109 ether && token.balanceOf(SECOND) == 0);
        require(adapter.positionUnits(FIRST) == 0 && adapter.positionUnits(SECOND) == 200 ether);
    }

    function testIlliquidityAndMinimumDoNotErasePosition() external {
        market.setIlliquid(true);
        vm.expectRevert(ERC4626Adapter.InvalidPosition.selector);
        vm.prank(FIRST);
        adapter.exit(1, block.timestamp);
        market.setIlliquid(false);
        vm.expectRevert(ERC4626Adapter.InvalidPosition.selector);
        vm.prank(FIRST);
        adapter.exit(100 ether + 1, block.timestamp);
        require(adapter.positionUnits(FIRST) == 100 ether);
    }

    function testPartialRedemptionDebitsOnlyCallerShares() external {
        vm.prank(FIRST);
        adapter.exitPartial(40 ether, 40 ether, block.timestamp);
        require(adapter.positionUnits(FIRST) == 60 ether && adapter.positionUnits(SECOND) == 200 ether);
        require(token.balanceOf(FIRST) == 40 ether);
        vm.expectRevert(ERC4626Adapter.InvalidPosition.selector);
        vm.prank(FIRST);
        adapter.exitPartial(60 ether, 1, block.timestamp);
    }

    function _enter(address vault, uint256 amount) private {
        vm.prank(vault);
        token.approve(address(adapter), amount);
        vm.prank(vault);
        adapter.enter(amount, amount, block.timestamp);
    }
}
