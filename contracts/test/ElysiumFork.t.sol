// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {AssetRegistry} from "../src/AssetRegistry.sol";
import {StrategyRegistry} from "../src/StrategyRegistry.sol";
import {VaultFactory} from "../src/VaultFactory.sol";
import {PersonalVault} from "../src/PersonalVault.sol";

interface ForkVm {
    function chainId(uint256 id) external;
    function prank(address caller) external;
    function deal(address, uint256) external;
}

interface TokenMetadata {
    function decimals() external view returns (uint8);
    function balanceOf(address) external view returns (uint256);
}

interface V2Factory {
    function getPair(address, address) external view returns (address);
    function allPairsLength() external view returns (uint256);
}

interface V2Router {
    function WETH() external view returns (address);
    function factory() external view returns (address);
}

interface V2Pair {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
    function totalSupply() external view returns (uint256);
}

interface V3Manager {
    function factory() external view returns (address);
    function WETH9() external view returns (address);
}

interface ForkERC20 is TokenMetadata {
    function approve(address spender, uint256 amount) external returns (bool);
}

interface ForkWrapped is ForkERC20 {
    function deposit() external payable;
}

interface ForkV3Factory {
    function getPool(address, address, uint24) external view returns (address);
}

interface ForkV3Pool {
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
    function tickSpacing() external view returns (int24);
    function liquidity() external view returns (uint128);
}

interface ForkV3Router {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }
    function exactInputSingle(ExactInputSingleParams calldata) external payable returns (uint256);
}

interface ForkV3Positions is V3Manager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    struct DecreaseLiquidityParams {
        uint256 tokenId;
        uint128 liquidity;
        uint256 amount0Min;
        uint256 amount1Min;
        uint256 deadline;
    }

    struct CollectParams {
        uint256 tokenId;
        address recipient;
        uint128 amount0Max;
        uint128 amount1Max;
    }
    function mint(MintParams calldata) external payable returns (uint256, uint128, uint256, uint256);
    function decreaseLiquidity(DecreaseLiquidityParams calldata) external payable returns (uint256, uint256);
    function collect(CollectParams calldata) external payable returns (uint256, uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
    function transferFrom(address from, address to, uint256 tokenId) external;
    function burn(uint256 tokenId) external payable;
}

contract ElysiumForkTest {
    ForkVm private constant vm = ForkVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function setUp() external {
        require(block.chainid == 99901 || block.chainid == 31337);
        // Exercise vault state only under the local chain guard while retaining fork storage.
        vm.chainId(31337);
    }
    address private constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address private constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address private constant UNIV2 = 0xBbBcC62853a5fA27b93d6Bab3E6F7ce841E25Df2;
    address private constant ROUTER_V2 = 0xE783DE89a7F0408687f051e3E6D0BEb62719EbAd;
    address private constant UNIV3 = 0x1707327F626496A7b5b3872e7E4d2879Df7d7a9f;
    address private constant MANAGER_V3 = 0xF025e0Fe9E331A0eF05c2ad3C4E9C64b625cda6f;

    address private constant ROUTER_V3 = 0x2d01411773c8C24805306E89A41F7855C3c4Fe65;

    receive() external payable {}

    function testForkCanonicalWrapDepositWithdraw() external {
        require(block.chainid == 31337 || block.chainid == 99901, "wrong fork");
        require(WHYPE.code.length > 0 && USDC.code.length > 0);
        require(TokenMetadata(WHYPE).decimals() == 18 && TokenMetadata(USDC).decimals() == 6);
        AssetRegistry assets = new AssetRegistry(address(this), WHYPE, USDC, 10 ether, 1_000e6);
        StrategyRegistry strategies = new StrategyRegistry(address(this), address(0));
        VaultFactory factory = new VaultFactory(assets, strategies, true);
        PersonalVault vault = PersonalVault(payable(factory.createVault(WHYPE)));
        vm.deal(address(this), 2 ether);
        vault.depositNative{value: 1 ether}();
        require(vault.idleAssets() == 1 ether && vault.deposited() == 1 ether);
        vault.withdraw(0.25 ether, true);
        vault.withdrawAll(true);
        require(vault.idleAssets() == 0 && vault.withdrawn() == 1 ether);
        require(address(this).balance == 2 ether && TokenMetadata(WHYPE).balanceOf(address(factory)) == 0);
    }

    function testForkUniswapWiringAndRealPool() external view {
        require(V2Factory(UNIV2).allPairsLength() > 0);
        require(V2Router(ROUTER_V2).WETH() == WHYPE && V2Router(ROUTER_V2).factory() == UNIV2);
        V2Pair pair = V2Pair(V2Factory(UNIV2).getPair(USDC, WHYPE));
        require(address(pair) != address(0) && pair.token0() == USDC && pair.token1() == WHYPE);
        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        require(reserve0 > 0 && reserve1 > 0 && pair.totalSupply() > 0);
        require(V3Manager(MANAGER_V3).factory() == UNIV3 && V3Manager(MANAGER_V3).WETH9() == WHYPE);
    }

    function testForkCanonicalUsdcDepositAndPartialWithdrawal() external {
        require(block.chainid == 31337 || block.chainid == 99901, "wrong fork");
        vm.deal(address(this), 1 ether);
        ForkWrapped(WHYPE).deposit{value: 0.02 ether}();
        require(ForkERC20(WHYPE).approve(ROUTER_V3, 0.02 ether));
        uint256 amount = ForkV3Router(ROUTER_V3)
            .exactInputSingle(ForkV3Router.ExactInputSingleParams(WHYPE, USDC, 500, address(this), 0.02 ether, 2, 0));
        AssetRegistry assets = new AssetRegistry(address(this), WHYPE, USDC, 10 ether, 1_000e6);
        StrategyRegistry strategies = new StrategyRegistry(address(this), address(0));
        VaultFactory factory = new VaultFactory(assets, strategies, true);
        PersonalVault vault = PersonalVault(payable(factory.createVault(USDC)));
        require(ForkERC20(USDC).approve(address(vault), amount));
        vault.deposit(amount);
        vault.withdraw(amount / 2, false);
        require(vault.idleAssets() == amount - amount / 2);
        vault.withdrawAll(false);
        require(vault.idleAssets() == 0 && vault.withdrawn() == amount && vault.deposited() == amount);
    }

    // Protocol-primitive test only. Its deliberately tiny swap and minima are not allocator policy.
    function testForkV3MintOwnAndClosePosition() external {
        require(block.chainid == 31337 || block.chainid == 99901, "wrong fork");
        uint24 tier = 500;
        ForkV3Pool pool = ForkV3Pool(ForkV3Factory(UNIV3).getPool(USDC, WHYPE, tier));
        require(address(pool).code.length > 0 && pool.liquidity() > 0);
        vm.deal(address(this), 1 ether);
        ForkWrapped(WHYPE).deposit{value: 0.1 ether}();
        require(ForkERC20(WHYPE).approve(ROUTER_V3, 0.02 ether));
        uint256 usdc = ForkV3Router(ROUTER_V3)
            .exactInputSingle(ForkV3Router.ExactInputSingleParams(WHYPE, USDC, tier, address(this), 0.02 ether, 1, 0));
        require(usdc > 1);
        (, int24 tick,,,,,) = pool.slot0();
        int24 spacing = pool.tickSpacing();
        int24 base = (tick / spacing) * spacing;
        if (tick < 0 && tick % spacing != 0) base -= spacing;

        ForkV3Positions manager = ForkV3Positions(MANAGER_V3);
        require(ForkERC20(USDC).approve(address(manager), usdc));
        require(ForkERC20(WHYPE).approve(address(manager), 0.06 ether));
        (uint256 tokenId, uint128 liquidity, uint256 supplied0, uint256 supplied1) = manager.mint(
            ForkV3Positions.MintParams(
                USDC,
                WHYPE,
                tier,
                base - spacing * 2,
                base + spacing * 2,
                usdc,
                0.06 ether,
                1,
                1,
                address(this),
                block.timestamp
            )
        );
        require(manager.ownerOf(tokenId) == address(this) && liquidity > 0 && supplied0 > 0 && supplied1 > 0);
        vm.prank(address(0xB0B));
        (bool unauthorized,) = address(manager)
            .call(abi.encodeCall(ForkV3Positions.transferFrom, (address(this), address(0xB0B), tokenId)));
        require(!unauthorized && manager.ownerOf(tokenId) == address(this));
        manager.decreaseLiquidity(ForkV3Positions.DecreaseLiquidityParams(tokenId, liquidity, 1, 1, block.timestamp));
        (uint256 amount0, uint256 amount1) =
            manager.collect(ForkV3Positions.CollectParams(tokenId, address(this), type(uint128).max, type(uint128).max));
        require(amount0 > 0 && amount1 > 0);
        manager.burn(tokenId);
    }
}
