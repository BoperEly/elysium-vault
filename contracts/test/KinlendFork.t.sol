// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

struct MarketParams {
    address loanToken;
    address collateralToken;
    address oracle;
    address irm;
    uint256 lltv;
}

interface KinlendVm {
    function warp(uint256 timestamp) external;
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
}
