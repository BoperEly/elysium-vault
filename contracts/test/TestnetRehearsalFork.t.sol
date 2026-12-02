// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {AssetRegistry} from "../src/AssetRegistry.sol";
import {StrategyRegistry} from "../src/StrategyRegistry.sol";
import {VaultFactory} from "../src/VaultFactory.sol";
import {PersonalVault} from "../src/PersonalVault.sol";

interface RehearsalVm {
    function deal(address, uint256) external;
    function prank(address) external;
}

contract TestnetRehearsalForkTest {
    RehearsalVm private constant vm = RehearsalVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant WHYPE = 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234;
    address private constant USDC = 0x7D29d8047B905000459c0E80c34a26CeedcB47b2;

    receive() external payable {}

    function testFeeFreeVaultAndPausedRecoveryUsingTestnetTokenRuntime() external {
        require(block.chainid == 99801);
        require(WHYPE.codehash == 0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353);
        require(USDC.codehash == 0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694);
        AssetRegistry assets = new AssetRegistry(address(this), WHYPE, USDC, 10 ether, 1000e6);
        StrategyRegistry strategies = new StrategyRegistry(address(this), address(0));
        VaultFactory factory = new VaultFactory(assets, strategies, true);
        PersonalVault vault = PersonalVault(payable(factory.createVault(WHYPE)));
        vm.deal(address(this), 1 ether);
        vault.depositNative{value: 1 ether}();
        require(vault.availableIdleAssets() == 1 ether && vault.feeBps() == 0);
        address delegate = address(0xBEeF);
        vault.setExecutor(delegate);
        require(vault.executor() == delegate);
        vm.prank(delegate);
        (bool withdrawn,) = address(vault).call(abi.encodeCall(PersonalVault.withdraw, (1 ether, true)));
        require(!withdrawn);
        vault.setExecutor(address(0));
        require(vault.executor() == address(0));
        vault.withdraw(0.25 ether, true);
        assets.setPaused(true);
        (bool deposited,) = address(vault).call{value: 0.1 ether}(abi.encodeCall(PersonalVault.depositNative, ()));
        require(!deposited);
        vault.withdrawAll(true);
        require(address(this).balance == 1 ether && vault.availableIdleAssets() == 0);
    }
}
