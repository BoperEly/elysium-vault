// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KinlendAdapter} from "../src/adapters/KinlendAdapter.sol";
import {AssetRegistry} from "../src/AssetRegistry.sol";
import {StrategyRegistry} from "../src/StrategyRegistry.sol";
import {VaultFactory} from "../src/VaultFactory.sol";
import {PersonalVault} from "../src/PersonalVault.sol";
import {ProductionCandidateFactory} from "../src/candidate/ProductionCandidateFactory.sol";
import {ForkWrapped, ForkV3Router, ForkERC20} from "./ElysiumFork.t.sol";

struct MarketParams {
    address loanToken;
    address collateralToken;
    address oracle;
    address irm;
    uint256 lltv;
}

interface KinlendVm {
    function warp(uint256 timestamp) external;
    function deal(address account, uint256 balance) external;
    function chainId(uint256 id) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
    function clearMockedCalls() external;
}

interface IKinlendBlue {
    function idToMarketParams(bytes32 id) external view returns (MarketParams memory);
    function market(bytes32 id) external view returns (uint128, uint128, uint128, uint128, uint128, uint128);
    function accrueInterest(MarketParams calldata params) external;
}

interface IKinlendOracle {
    function price() external view returns (uint256);
}

contract KinlendForkTest {
    KinlendVm private constant vm = KinlendVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IKinlendBlue private constant blue = IKinlendBlue(0x8410eD2fCec62F4B314B15697F9c5e5524763A10);
    bytes32 private constant WHYPE_MARKET = 0x116ec678199c1f2363801510f46e735bebc50567f8eff116d2ac9f41187cd98f;
    address private constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address private constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address private constant ROUTER = 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;
    event log_named_uint(string key, uint256 val);

    function testForkProductionCandidateKeepsCreationAndAdmissionPermanentlyClosed() external {
        bytes32 review = keccak256("local rehearsal only");
        AssetRegistry assets = new AssetRegistry(address(this), WHYPE, USDC, 10 ether, 1_000e6);
        StrategyRegistry openStrategies = new StrategyRegistry(address(this), address(this));
        _requireInvalidCandidate(assets, openStrategies, review);
        StrategyRegistry closedStrategies = new StrategyRegistry(address(this), address(0));
        _requireInvalidCandidate(assets, closedStrategies, bytes32(0));
        ProductionCandidateFactory candidate = new ProductionCandidateFactory(assets, closedStrategies, review);
        require(candidate.reviewCommitment() == review && !candidate.creationEnabled());
        vm.expectRevert(VaultFactory.VaultUnavailable.selector);
        candidate.createVault(USDC);
        vm.chainId(31337);
        vm.expectRevert(VaultFactory.VaultUnavailable.selector);
        candidate.createVaultWithFee(USDC, address(this), 100);
        vm.expectRevert(StrategyRegistry.Forbidden.selector);
        closedStrategies.approve(address(1), USDC, bytes32(0));
    }

    function deployCandidate(AssetRegistry assets, StrategyRegistry strategies, bytes32 review) external {
        new ProductionCandidateFactory(assets, strategies, review);
    }

    function _requireInvalidCandidate(AssetRegistry assets, StrategyRegistry strategies, bytes32 review) private {
        try this.deployCandidate(assets, strategies, review) {
            revert("candidate unexpectedly accepted configuration");
        } catch (bytes memory reason) {
            require(bytes4(reason) == ProductionCandidateFactory.CandidateConfiguration.selector);
        }
    }

    function testForkKinlendAdapterRejectsMainnetConstruction() external {
        require(block.chainid == 99901);
        vm.expectRevert(KinlendAdapter.UnsupportedDeployment.selector);
        this.deployKinlend();
    }

    function deployKinlend() external {
        new KinlendAdapter();
    }

    function testForkObservedWhypeMarketAccruesAtItsOwnRate() external {
        require(block.chainid == 99901);
        MarketParams memory params = blue.idToMarketParams(WHYPE_MARKET);
        require(keccak256(abi.encode(params)) == WHYPE_MARKET);
        require(params.loanToken == 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65);
        require(params.collateralToken == 0xbA876237B0F021A6c6D852d6c26E107997cC5E81);
        require(IKinlendOracle(params.oracle).price() > 0);
        (uint128 supplied,, uint128 borrowed,,,) = blue.market(WHYPE_MARKET);
        require(supplied > borrowed && borrowed > 0);
        vm.warp(block.timestamp + 1 days);
        blue.accrueInterest(params);
        (uint128 afterSupply,, uint128 afterBorrow,,,) = blue.market(WHYPE_MARKET);
        require(afterBorrow > borrowed && afterSupply - supplied == afterBorrow - borrowed);
    }

    function testForkKinlendSupplyAccruePartialFullAndEmergencyRedemption() external {
        require(block.chainid == 99901);
        vm.chainId(31337);
        KinlendAdapter adapter = new KinlendAdapter();
        AssetRegistry assets = new AssetRegistry(address(this), WHYPE, USDC, 10 ether, 1_000e6);
        StrategyRegistry strategies = new StrategyRegistry(address(this), address(this));
        VaultFactory factory = new VaultFactory(assets, strategies, true);
        PersonalVault vault = PersonalVault(payable(factory.createVault(USDC)));
        strategies.approve(address(adapter), USDC, address(adapter).codehash);
        vault.approveAdapter(address(adapter));
        uint256 received = _obtainUsdc();
        require(ForkERC20(USDC).approve(address(vault), received));
        vault.deposit(received);
        uint256 principal = received / 5;
        vault.allocate(principal, principal * 990_000, block.timestamp);
        uint256 shares = adapter.positionUnits(address(vault));
        require(shares > 0 && adapter.availableLiquidity() >= principal);
        vm.expectRevert(KinlendAdapter.InvalidSettlement.selector);
        vm.prank(address(0xBEEF));
        adapter.exit(0, block.timestamp);
        vm.warp(block.timestamp + 30 days);
        blue.accrueInterest(blue.idToMarketParams(WHYPE_MARKET));
        require(adapter.value(address(vault)) > principal);
        vm.mockCall(USDC, abi.encodeCall(IERC20.balanceOf, (address(blue))), abi.encode(uint256(0)));
        vm.expectRevert(KinlendAdapter.InsufficientLiquidity.selector);
        vault.exit(1, block.timestamp);
        require(vault.positionUnits() == shares && adapter.positionUnits(address(vault)) == shares);
        vm.clearMockedCalls();
        uint256 before = vault.idleAssets();
        vault.exitPartial(shares / 2, principal / 2, block.timestamp);
        require(vault.idleAssets() > before && adapter.positionUnits(address(vault)) == shares - shares / 2);
        vm.expectRevert(KinlendAdapter.InvalidSettlement.selector);
        vault.exit(received, block.timestamp);
        vault.exit(1, block.timestamp);
        require(vault.realizedPnl() > 0 && adapter.positionUnits(address(vault)) == 0);
        emit log_named_uint("Allocated USDC base units", principal);
        emit log_named_uint("Supply shares", shares);
        emit log_named_uint("Realized lending interest in USDC base units", uint256(vault.realizedPnl()));
        vault.allocate(principal, 1, block.timestamp);
        assets.setPaused(true);
        strategies.disable(address(adapter));
        vault.emergencyExit(0, block.timestamp);
        require(vault.activeAdapter() == address(0) && adapter.positionUnits(address(vault)) == 0);
        vault.withdrawAll(false);
        require(vault.idleAssets() == 0);
    }

    function _obtainUsdc() private returns (uint256) {
        vm.deal(address(this), 1 ether);
        ForkWrapped(WHYPE).deposit{value: 0.2 ether}();
        require(ForkERC20(WHYPE).approve(ROUTER, 0.2 ether));
        return ForkV3Router(ROUTER)
            .exactInputSingle(
                ForkV3Router.ExactInputSingleParams(WHYPE, USDC, 500, address(this), 0.2 ether, 1_000_000, 0)
            );
    }
}
