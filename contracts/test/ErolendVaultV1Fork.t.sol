// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ErolendVaultFactoryV1} from "../src/v1/ErolendVaultFactoryV1.sol";
import {ErolendVaultV1} from "../src/v1/ErolendVaultV1.sol";
import {KinlendAdapter} from "../src/adapters/KinlendAdapter.sol";
import {ForkWrapped, ForkV3Router, ForkERC20} from "./ElysiumFork.t.sol";

interface V1Vm {
    function chainId(uint256 id) external;
    function deal(address account, uint256 balance) external;
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
}

contract ReviewFixtureV1 {
    bool private open = true;

    function setOpen(bool value) external {
        open = value;
    }

    function qualified(address, address, uint256) external view returns (bool) {
        return open;
    }
}

contract ErolendVaultV1ForkTest {
    V1Vm private constant vm = V1Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant guardian = address(0xA1);
    address private constant reviewer = address(0xB1);
    address private constant executor = address(0xC1);
    address private constant outsider = address(0xD1);
    bytes32 private constant review = keccak256("disposable V1 fork review");

    receive() external payable {}

    function _launch() private returns (ErolendVaultFactoryV1 factory) {
        require(block.chainid == 99901 && block.number == 14_825_990);
        vm.chainId(31337);
        factory = new ErolendVaultFactoryV1(address(this), guardian, reviewer, review);
        address stablecoin = factory.stablecoin();
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        factory.createVault(stablecoin);
        factory.scheduleActivation(review);
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        factory.activate(review);
        vm.prank(guardian);
        factory.pause();
        vm.warp(block.timestamp + 2 days);
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        factory.activate(review);
        factory.scheduleActivation(review);
        vm.warp(block.timestamp + 2 days);
        factory.activate(review);
    }

    function testForkV1NativeCustodyCapIsolationAndPausedRecovery() external {
        ErolendVaultFactoryV1 factory = _launch();
        address whype = factory.wrappedNative();
        ErolendVaultV1 vault = ErolendVaultV1(payable(factory.createVault(whype)));
        vm.prank(outsider);
        ErolendVaultV1 isolated = ErolendVaultV1(payable(factory.createVault(whype)));
        require(address(vault) != address(isolated) && vault.owner() == address(this) && isolated.owner() == outsider);
        vm.deal(address(this), 8 ether);
        vm.expectRevert(ErolendVaultV1.InvalidAmount.selector);
        vault.depositNative{value: 4 ether + 1}();
        vault.depositNative{value: 3 ether}();
        require(factory.outstandingPrincipal(whype) == 3 ether && ForkERC20(whype).balanceOf(address(isolated)) == 0);
        vm.expectRevert(ErolendVaultV1.Forbidden.selector);
        vm.prank(outsider);
        vault.withdraw(1 ether, true);
        vm.prank(guardian);
        factory.pause();
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        vault.depositNative{value: 1}();
        uint256 balanceBefore = address(this).balance;
        vault.withdraw(1 ether, true);
        require(address(this).balance == balanceBefore + 1 ether);
        vault.withdrawAll(false);
        require(ForkERC20(whype).balanceOf(address(this)) == 2 ether && factory.outstandingPrincipal(whype) == 0);
    }

    function testForkV1USDCSettlementQualificationAndRevokedUnwind() external {
        ErolendVaultFactoryV1 factory = _launch();
        address usdc = factory.stablecoin();
        KinlendAdapter adapter = new KinlendAdapter();
        ReviewFixtureV1 verifier = new ReviewFixtureV1();
        factory.proposeStrategy(
            address(adapter), usdc, address(verifier), 20e6, uint64(block.timestamp + 6 days), review
        );
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        vm.prank(reviewer);
        factory.admitStrategy(address(adapter), review);
        vm.warp(block.timestamp + 2 days);
        vm.prank(reviewer);
        factory.admitStrategy(address(adapter), review);
        ErolendVaultV1 vault = ErolendVaultV1(payable(factory.createVault(usdc)));
        uint256 obtained = _swappedUsdc(factory.wrappedNative(), usdc);
        require(ForkERC20(usdc).approve(address(vault), obtained));
        vault.deposit(obtained);
        uint256 amount = obtained / 10;
        vault.authorizeAllocation(
            ErolendVaultV1.Grant(executor, address(adapter), amount, 1, uint64(block.timestamp + 60))
        );
        vm.expectRevert(ErolendVaultV1.Forbidden.selector);
        vm.prank(executor);
        vault.allocate(address(adapter), amount + 1, 1, block.timestamp);
        verifier.setOpen(false);
        vm.expectRevert(ErolendVaultFactoryV1.Forbidden.selector);
        vm.prank(executor);
        vault.allocate(address(adapter), amount, 1, block.timestamp);
        verifier.setOpen(true);
        vm.prank(executor);
        vault.allocate(address(adapter), amount, 1, block.timestamp);
        require(factory.strategyExposure(address(adapter)) == amount);
        uint256 units = vault.positionUnits();
        require(units > 1);
        vm.expectRevert(ErolendVaultV1.Forbidden.selector);
        vm.prank(executor);
        vault.settle(units, 0, block.timestamp);
        vm.prank(guardian);
        factory.revokeStrategy(address(adapter));
        vm.prank(guardian);
        factory.pause();
        vault.settle(units / 2, 1, block.timestamp);
        vault.settle(vault.positionUnits(), 0, block.timestamp);
        require(factory.strategyExposure(address(adapter)) == 0 && vault.activeAdapter() == address(0));
        vault.withdrawAll(false);
        require(factory.outstandingPrincipal(usdc) == 0 && ForkERC20(usdc).balanceOf(address(vault)) == 0);
    }

    function _swappedUsdc(address whype, address usdc) private returns (uint256) {
        vm.deal(address(this), 1 ether);
        ForkWrapped(whype).deposit{value: 0.2 ether}();
        address router = 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;
        require(ForkERC20(whype).approve(router, 0.2 ether));
        return ForkV3Router(router)
            .exactInputSingle(
                ForkV3Router.ExactInputSingleParams(whype, usdc, 500, address(this), 0.2 ether, 1_000_000, 0)
            );
    }
}
