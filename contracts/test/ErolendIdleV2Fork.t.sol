// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ErolendIdleFactoryV2} from "../src/v2/ErolendIdleFactoryV2.sol";
import {ErolendVaultV1} from "../src/v1/ErolendVaultV1.sol";
import {ForkWrapped, ForkV3Router, ForkERC20} from "./ElysiumFork.t.sol";

interface IdleV2Vm {
    function deal(address account, uint256 balance) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
}

contract ErolendIdleV2ForkTest {
    IdleV2Vm private constant vm = IdleV2Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant admin = address(0xA1);
    address private constant router = 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;

    receive() external payable {}

    function testForkIdleV2ImmediateEntryAndOwnerExitDuringPause() external {
        ErolendIdleFactoryV2 factory = new ErolendIdleFactoryV2(admin);
        address whype = factory.wrappedNative();
        address usdc = factory.stablecoin();
        vm.expectRevert(ErolendIdleFactoryV2.Forbidden.selector);
        factory.createVault(whype);
        vm.expectRevert(ErolendIdleFactoryV2.Forbidden.selector);
        factory.setDepositsOpen(true);
        vm.prank(admin);
        factory.setDepositsOpen(true);
        ErolendVaultV1 nativeVault = ErolendVaultV1(payable(factory.createVault(whype)));
        ErolendVaultV1 stableVault = ErolendVaultV1(payable(factory.createVault(usdc)));
        require(nativeVault.owner() == address(this) && address(stableVault.asset()) == usdc);
        require(!factory.matches(router, whype));
        vm.deal(address(this), 10 ether);
        vm.expectRevert(ErolendVaultV1.InvalidAmount.selector);
        nativeVault.depositNative{value: 4 ether + 1}();
        nativeVault.depositNative{value: 0.001 ether}();
        ForkWrapped(whype).deposit{value: 0.1 ether}();
        require(ForkERC20(whype).approve(router, 0.1 ether));
        ForkV3Router(router)
            .exactInputSingle(ForkV3Router.ExactInputSingleParams(whype, usdc, 500, address(this), 0.1 ether, 1e6, 0));
        require(ForkERC20(usdc).approve(address(stableVault), 1e6));
        stableVault.deposit(1e6);
        vm.expectRevert(ErolendVaultV1.Forbidden.selector);
        vm.prank(admin);
        nativeVault.withdrawAll(true);
        vm.expectRevert(ErolendVaultV1.Forbidden.selector);
        vm.prank(admin);
        stableVault.withdrawAll(false);
        vm.prank(admin);
        factory.setDepositsOpen(false);
        vm.expectRevert(ErolendIdleFactoryV2.Forbidden.selector);
        nativeVault.depositNative{value: 1}();
        uint256 nativeBefore = address(this).balance;
        uint256 stableBefore = ForkERC20(usdc).balanceOf(address(this));
        nativeVault.withdrawAll(true);
        stableVault.withdrawAll(false);
        require(address(this).balance == nativeBefore + 0.001 ether);
        require(ForkERC20(usdc).balanceOf(address(this)) == stableBefore + 1e6);
        require(factory.outstandingPrincipal(whype) == 0 && factory.outstandingPrincipal(usdc) == 0);
    }
}
