// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PersonalVault} from "../src/PersonalVault.sol";
import {AssetRegistry} from "../src/AssetRegistry.sol";
import {StrategyRegistry} from "../src/StrategyRegistry.sol";
import {VaultFactory} from "../src/VaultFactory.sol";
import {RiskManager} from "../src/RiskManager.sol";
import {IStrategyAdapter} from "../src/interfaces/IStrategyAdapter.sol";

interface Vm {
    function chainId(uint256 id) external;
    function prank(address) external;
    function expectRevert(bytes4) external;
    function deal(address, uint256) external;
    function targetContract(address) external;
}

contract TestAsset is ERC20 {
    bool public taxed;
    bool public extraDebit;
    constructor(string memory symbol_) ERC20(symbol_, symbol_) {}

    function mint(address recipient, uint256 amount) external {
        _mint(recipient, amount);
    }

    function loseLiquidity(address holder, uint256 amount) external {
        _burn(holder, amount);
    }

    function setTaxed(bool v) external {
        taxed = v;
    }

    function setExtraDebit(bool enabled) external {
        extraDebit = enabled;
    }

    function _update(address from, address to, uint256 amount) internal override {
        if (taxed && from != address(0) && to != address(0) && amount > 0) {
            super._update(from, address(0), 1);
            amount--;
        }
        if (extraDebit && from != address(0) && to != address(0) && amount > 0) super._update(from, address(0), 1);
        super._update(from, to, amount);
    }
}

contract TestWrapped is TestAsset {
    constructor() TestAsset("TEST-WHYPE") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _burn(msg.sender, amount);
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok);
    }
}

contract TestAdapter is IStrategyAdapter {
    address public immutable asset;
    mapping(address => uint256) public positionUnits;
    uint256 public settlementBps = 10_000;
    bool public unavailable;
    bool public badEntry;
    bool public attemptedReentrancy;

    constructor(address token) {
        asset = token;
    }

    function setExit(uint256 bps, bool illiquid) external {
        settlementBps = bps;
        unavailable = illiquid;
    }

    function setBadEntry(bool enabled) external {
        badEntry = enabled;
    }

    function value(address vault) external view returns (uint256) {
        return positionUnits[vault];
    }

    function enter(uint256 amount, uint256, uint256) external {
        (bool ok, bytes memory result) =
            msg.sender.call(abi.encodeCall(PersonalVault.allocate, (1, 1, block.timestamp)));
        require(!ok && bytes4(result) == ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        (bool viewOk,) = msg.sender.staticcall(abi.encodeCall(PersonalVault.position, ()));
        require(!viewOk);
        attemptedReentrancy = true;
        IERC20(asset).transferFrom(msg.sender, address(this), amount);
        positionUnits[msg.sender] = badEntry ? 0 : amount;
    }

    function exit(uint256 minimumAssets, uint256) external {
        require(!unavailable, "illiquid");
        uint256 payout = positionUnits[msg.sender] * settlementBps / 10_000;
        require(payout >= minimumAssets);
        positionUnits[msg.sender] = 0;
        IERC20(asset).transfer(msg.sender, payout);
    }

    function exitPartial(uint256 units, uint256 minimumAssets, uint256) external {
        require(!unavailable, "illiquid");
        uint256 payout = units * settlementBps / 10_000;
        require(payout >= minimumAssets);
        positionUnits[msg.sender] -= units;
        IERC20(asset).transfer(msg.sender, payout);
    }

    function claim(uint256 amount, uint256) external {
        IERC20(asset).transfer(msg.sender, amount);
    }
}

contract VaultTest {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant OWNER = address(0xA11CE);
    address internal constant BOT = address(0xB07);
    address internal constant TREASURY = address(0xFEE);
    TestWrapped internal wrapped;
    TestAsset internal token;
    TestAdapter internal adapter;
    AssetRegistry internal assets;
    StrategyRegistry internal registry;
    VaultFactory internal factory;
    PersonalVault internal vault;

    function setUp() public {
        wrapped = new TestWrapped();
        token = new TestAsset("TEST-USDC");
        assets = new AssetRegistry(address(this), address(wrapped), address(token), 100 ether, 10_000 ether);
        registry = new StrategyRegistry(address(this), address(this));
        factory = new VaultFactory(assets, registry, true);
        adapter = new TestAdapter(address(token));
        registry.approve(address(adapter), address(token), address(adapter).codehash);
        vm.prank(OWNER);
        vault = PersonalVault(payable(factory.createVaultWithFee(address(token), TREASURY, 1_000)));
        token.mint(OWNER, 10_000 ether);
        token.mint(address(adapter), 10_000 ether);
        vm.prank(OWNER);
        token.approve(address(vault), type(uint256).max);
    }

    function testReleaseChainGuardsAndFeeFreeTestnet() external {
        _deposit(100 ether);
        _enable();
        vm.chainId(99901);
        VaultFactory blocked = new VaultFactory(assets, registry, true);
        require(!blocked.creationEnabled());
        vm.expectRevert(VaultFactory.VaultUnavailable.selector);
        blocked.createVault(address(token));
        vm.expectRevert(PersonalVault.ChainRestricted.selector);
        new PersonalVault(OWNER, address(token), assets, registry, address(0), 0);
        vm.expectRevert(PersonalVault.ChainRestricted.selector);
        vm.prank(OWNER);
        vault.deposit(1 ether);
        vm.expectRevert(PersonalVault.ChainRestricted.selector);
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        vm.chainId(99801);
        vm.expectRevert(PersonalVault.ChainRestricted.selector);
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        VaultFactory blockedRehearsal = new VaultFactory(assets, registry, true);
        require(!blockedRehearsal.creationEnabled());
        StrategyRegistry testnetRegistry = new StrategyRegistry(address(this), address(0));
        VaultFactory rehearsal = new VaultFactory(assets, testnetRegistry, true);
        vm.expectRevert(VaultFactory.VaultUnavailable.selector);
        vm.prank(OWNER);
        rehearsal.createVaultWithFee(address(token), TREASURY, 1000);
        vm.prank(OWNER);
        PersonalVault testnetVault = PersonalVault(payable(rehearsal.createVault(address(token))));
        require(testnetVault.feeBps() == 0 && testnetVault.owner() == OWNER);
    }

    function testFeeReserveInsolvencyReportsZeroAndBlocksFeeDrain() external {
        _deposit(100 ether);
        _enable();
        _roundTrip(20 ether, 15_000);
        require(vault.feeClaimable() == 1 ether);
        token.loseLiquidity(address(vault), vault.idleAssets() - 0.5 ether);
        require(vault.availableIdleAssets() == 0);
        vm.expectRevert(PersonalVault.InsufficientFeeLiquidity.selector);
        vm.prank(TREASURY);
        vault.claimFees();
        require(vault.feeClaimable() == 1 ether && vault.idleAssets() == 0.5 ether);
    }

    function testNewDepositDuringPositionDoesNotChangeItsBasis() external {
        _deposit(100 ether);
        _enable();
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        adapter.setExit(12_000, false);
        _deposit(40 ether);
        vm.prank(OWNER);
        vault.exitPartial(10 ether, 12 ether, block.timestamp);
        require(vault.deposited() == 140 ether && vault.positionCost() == 10 ether && vault.realizedPnl() == 2 ether);
        adapter.setExit(8_000, false);
        vm.prank(OWNER);
        vault.exit(8 ether, block.timestamp);
        require(vault.realizedPnl() == 0 && vault.feeAccrued() == 0 && vault.availableIdleAssets() == 140 ether);
    }

    function testIsolationPauseAndPartialWithdrawal() external {
        _deposit(100 ether);
        address strangerVault = factory.createVault(address(token));
        require(strangerVault != address(vault));
        require(token.balanceOf(address(factory)) == 0);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vault.withdraw(1, false);
        assets.setPaused(true);
        vm.expectRevert(PersonalVault.DepositsPaused.selector);
        vm.prank(OWNER);
        vault.deposit(1);
        vm.prank(OWNER);
        vault.withdraw(15 ether, false);
        vm.prank(OWNER);
        vault.withdrawAll(false);
        require(vault.deposited() == 100 ether && vault.withdrawn() == 100 ether);
        require(vault.idleAssets() == 0 && vault.feeAccrued() == 0);
    }

    function testExecutorLimitsAndRevocation() external {
        _deposit(100 ether);
        _enable();
        vm.expectRevert(RiskManager.RiskLimit.selector);
        vm.prank(BOT);
        vault.allocate(20 ether + 1, 1, block.timestamp);
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        require(adapter.attemptedReentrancy());
        require(token.allowance(address(vault), address(adapter)) == 0);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.emergencyExit(0, block.timestamp);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.exit(1, block.timestamp);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.exitPartial(1, 1, block.timestamp);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.claim(1, block.timestamp);
        vm.prank(OWNER);
        vault.setExecutor(address(0));
        vm.prank(OWNER);
        vault.exit(20 ether, block.timestamp);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.allocate(1, 1, block.timestamp);
    }

    function testExecutorPermissionIsBoundedSingleUseAndCanBeRevoked() external {
        _deposit(100 ether);
        _enable();
        vm.prank(OWNER);
        vault.authorizeAllocation(10 ether, 10 ether, uint64(block.timestamp));
        vm.expectRevert(PersonalVault.AllocationPermissionUnavailable.selector);
        vm.prank(BOT);
        vault.allocate(11 ether, 11 ether, block.timestamp);
        vm.expectRevert(PersonalVault.AllocationPermissionUnavailable.selector);
        vm.prank(BOT);
        vault.allocate(10 ether, 1 ether, block.timestamp);
        vm.prank(BOT);
        vault.allocate(10 ether, 10 ether, block.timestamp);
        vm.prank(OWNER);
        vault.exit(10 ether, block.timestamp);
        vm.expectRevert(PersonalVault.AllocationPermissionUnavailable.selector);
        vm.prank(BOT);
        vault.allocate(10 ether, 10 ether, block.timestamp);
        vm.prank(OWNER);
        vault.authorizeAllocation(10 ether, 10 ether, uint64(block.timestamp));
        vm.prank(OWNER);
        vault.revokeAllocation();
        vm.expectRevert(PersonalVault.AllocationPermissionUnavailable.selector);
        vm.prank(BOT);
        vault.allocate(10 ether, 10 ether, block.timestamp);
    }

    function testCompleteLossEmergencySettlementAndForcedNativeRecovery() external {
        _deposit(100 ether);
        _enable();
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        adapter.setExit(0, false);
        vm.prank(OWNER);
        vault.emergencyExit(0, block.timestamp);
        require(vault.realizedPnl() == -20 ether && vault.availableIdleAssets() == 80 ether);
        require(vault.feeAccrued() == 0 && vault.executor() == address(0) && vault.approvedAdapter() == address(0));
        vm.deal(address(vault), 1 ether);
        uint256 beforeBalance = OWNER.balance;
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.recoverForcedNative();
        vm.prank(OWNER);
        vault.recoverForcedNative();
        require(OWNER.balance == beforeBalance + 1 ether && vault.availableIdleAssets() == 80 ether);
    }

    function testGuardianAndReviewerCannotControlOwnerFunds() external {
        address reviewer = address(0xC0DE);
        StrategyRegistry separated = new StrategyRegistry(address(this), reviewer);
        VaultFactory separateFactory = new VaultFactory(assets, separated, true);
        vm.prank(OWNER);
        PersonalVault personal = PersonalVault(payable(separateFactory.createVault(address(token))));
        vm.prank(OWNER);
        token.approve(address(personal), 10 ether);
        vm.prank(OWNER);
        personal.deposit(10 ether);

        vm.expectRevert(StrategyRegistry.Forbidden.selector);
        separated.approve(address(adapter), address(token), address(adapter).codehash);
        vm.prank(reviewer);
        separated.approve(address(adapter), address(token), address(adapter).codehash);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(reviewer);
        personal.approveAdapter(address(adapter));
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        personal.setExecutor(address(this));

        assets.setPaused(true);
        separated.disable(address(adapter));
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        personal.withdrawAll(false);
        vm.prank(OWNER);
        personal.withdrawAll(false);
        require(personal.idleAssets() == 0 && personal.withdrawn() == 10 ether);
    }

    function testIlliquidityAndDisabledAdapterStillAllowIdleWithdrawal() external {
        _deposit(100 ether);
        _enable();
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        registry.disable(address(adapter));
        assets.setPaused(true);
        adapter.setExit(10_000, true);
        vm.prank(OWNER);
        vault.withdraw(80 ether, false);
        require(vault.idleAssets() == 0 && vault.positionCost() == 20 ether);
        (bool available,,) = vault.position();
        require(!available);
        adapter.setExit(8_000, false);
        vm.prank(OWNER);
        vault.emergencyExit(16 ether, block.timestamp);
        require(vault.idleAssets() == 16 ether && vault.realizedPnl() == -4 ether);
    }

    function testFeeLossCarryAcrossDepositsAndPartialWithdrawals() external {
        _deposit(1_000 ether);
        _enable();
        _roundTrip(100 ether, 11_000);
        require(vault.feeAccrued() == 1 ether);
        vm.prank(OWNER);
        vault.withdraw(500 ether, false);
        _deposit(200 ether);
        _roundTrip(100 ether, 9_000);
        _roundTrip(100 ether, 11_000);
        require(vault.feeAccrued() == 1 ether);
        _roundTrip(100 ether, 11_000);
        require(vault.feeAccrued() == 2 ether && vault.realizedPnl() == 18 ether);
        vm.prank(TREASURY);
        vault.claimFees();
        require(token.balanceOf(TREASURY) == 2 ether);
    }

    function testRewardFeeReserveDoesNotConsumePrincipal() external {
        _deposit(100 ether);
        _enable();
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        vm.prank(OWNER);
        vault.claim(40 ether, block.timestamp);
        require(vault.feeAccrued() == 0 && vault.availableIdleAssets() == 116 ether);
        vm.prank(OWNER);
        vault.withdraw(116 ether, false);
        adapter.setExit(0, false);
        vm.prank(OWNER);
        vault.emergencyExit(0, block.timestamp);
        require(vault.feeAccrued() == 2 ether && vault.availableIdleAssets() == 2 ether);
        vm.prank(OWNER);
        vault.withdrawAll(false);
        vm.prank(TREASURY);
        vault.claimFees();
        require(vault.idleAssets() == 0 && token.balanceOf(TREASURY) == 2 ether);
    }

    function testBadEntryRevertsTokenTransferAndApproval() external {
        _deposit(100 ether);
        _enable();
        adapter.setBadEntry(true);
        vm.expectRevert(PersonalVault.InvalidSettlement.selector);
        vm.prank(BOT);
        vault.allocate(20 ether, 1, block.timestamp);
        require(vault.idleAssets() == 100 ether && token.allowance(address(vault), address(adapter)) == 0);
    }

    function testTaxedAssetCannotCreateFalseDeposit() external {
        token.setTaxed(true);
        vm.expectRevert(PersonalVault.InvalidSettlement.selector);
        vm.prank(OWNER);
        vault.deposit(10 ether);
        require(vault.idleAssets() == 0 && vault.deposited() == 0);
    }

    function testOneExactDebitOnDepositWithdrawalAndFeeClaim() external {
        token.setExtraDebit(true);
        vm.expectRevert(PersonalVault.InvalidSettlement.selector);
        vm.prank(OWNER);
        vault.deposit(10 ether);
        require(vault.deposited() == 0);
        token.setExtraDebit(false);
        _deposit(100 ether);
        _enable();
        _roundTrip(20 ether, 15_000);
        token.setExtraDebit(true);
        uint256 idle = vault.idleAssets();
        vm.expectRevert(PersonalVault.InvalidSettlement.selector);
        vm.prank(OWNER);
        vault.withdraw(10 ether, false);
        vm.expectRevert(PersonalVault.InvalidSettlement.selector);
        vm.prank(TREASURY);
        vault.claimFees();
        require(vault.withdrawn() == 0 && vault.idleAssets() == idle && vault.feeClaimable() == 1 ether);
    }

    function testPartialExitKeepsProportionalBasisAndReservesFeesThroughLoss() external {
        _deposit(100 ether);
        _enable();
        vm.prank(BOT);
        vault.allocate(20 ether, 20 ether, block.timestamp);
        adapter.setExit(12_000, false);
        vm.expectRevert(PersonalVault.Unauthorized.selector);
        vm.prank(BOT);
        vault.exitPartial(5 ether, 6 ether, block.timestamp);
        assets.setPaused(true);
        registry.disable(address(adapter));
        vm.prank(OWNER);
        vault.exitPartial(5 ether, 6 ether, block.timestamp);
        require(vault.positionCost() == 15 ether && vault.positionUnits() == 15 ether);
        require(vault.realizedPnl() == 1 ether && vault.feeClaimable() == 0);
        require(vault.availableIdleAssets() == 85.9 ether);
        adapter.setExit(8_000, false);
        vm.prank(OWNER);
        vault.exitPartial(6 ether, 4.8 ether, block.timestamp);
        require(vault.positionCost() == 9 ether && vault.realizedPnl() == -0.2 ether);
        require(vault.availableIdleAssets() == 90.8 ether && vault.feeClaimable() == 0);
        vm.prank(OWNER);
        vault.emergencyExit(7.2 ether, block.timestamp);
        require(vault.realizedPnl() == -2 ether && vault.feeAccrued() == 0);
        require(vault.availableIdleAssets() == 98 ether);
    }

    function testNativeRoundTrip() external {
        vm.prank(OWNER);
        PersonalVault nativeVault = PersonalVault(payable(factory.createVault(address(wrapped))));
        vm.deal(OWNER, 3 ether);
        vm.prank(OWNER);
        nativeVault.depositNative{value: 2 ether}();
        vm.prank(OWNER);
        nativeVault.withdraw(1 ether, true);
        require(OWNER.balance == 2 ether && nativeVault.idleAssets() == 1 ether);
        require(nativeVault.feeBps() == 0);
    }

    function testFuzzIdleConservation(uint96 rawDeposit, uint96 rawWithdrawal) external {
        uint256 amount = uint256(rawDeposit) % (9_000 ether) + 1;
        uint256 withdrawal = uint256(rawWithdrawal) % amount + 1;
        _deposit(amount);
        vm.prank(OWNER);
        vault.withdraw(withdrawal, false);
        require(vault.idleAssets() + vault.withdrawn() == vault.deposited());
    }

    function _deposit(uint256 amount) private {
        vm.prank(OWNER);
        vault.deposit(amount);
    }

    function _enable() private {
        vm.prank(OWNER);
        vault.approveAdapter(address(adapter));
        vm.prank(OWNER);
        vault.setExecutor(BOT);
        vm.prank(OWNER);
        vault.authorizeAllocation(10_000 ether, 1, uint64(block.timestamp));
    }

    function _roundTrip(uint256 amount, uint256 bps) private {
        vm.prank(OWNER);
        vault.authorizeAllocation(uint128(amount), amount, uint64(block.timestamp));
        vm.prank(BOT);
        vault.allocate(amount, amount, block.timestamp);
        adapter.setExit(bps, false);
        vm.prank(OWNER);
        vault.exit(1, block.timestamp);
    }
}

contract IdleInvariantTest {
    PersonalVault private vault;
    VaultFactory private factory;
    TestAsset private token;
    address[] private handlers;

    function setUp() external {
        token = new TestAsset("MOCK");
        AssetRegistry assets =
            new AssetRegistry(address(this), address(new TestWrapped()), address(token), 100 ether, 10_000 ether);
        StrategyRegistry registry = new StrategyRegistry(address(this), address(0));
        factory = new VaultFactory(assets, registry, true);
        // Fuzz the immutable owner’s deposit and withdrawal entry points.
        vault = PersonalVault(payable(factory.createVault(address(token))));
        token.mint(address(this), 10_000 ether);
        token.approve(address(vault), type(uint256).max);
        handlers.push(address(this));
    }

    function targetContracts() external view returns (address[] memory) {
        return handlers;
    }

    function deposit(uint96 raw) external {
        if (vault.idleAssets() < 9_999 ether) vault.deposit(uint256(raw) % 1 ether + 1);
    }

    function withdraw(uint96 raw) external {
        uint256 idle = vault.idleAssets();
        if (idle != 0) vault.withdraw(uint256(raw) % idle + 1, false);
    }

    function invariantIdleConservationAndFactoryIsolation() external view {
        require(vault.idleAssets() + vault.withdrawn() == vault.deposited());
        require(token.balanceOf(address(factory)) == 0);
        require(vault.feeAccrued() == 0);
    }
}
