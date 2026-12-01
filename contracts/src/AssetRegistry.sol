// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

contract AssetRegistry {
    error InvalidConfig();

    address public immutable guardian;
    address public immutable wrappedNative;
    mapping(address => uint256) public cap;
    bool public paused;

    constructor(address guardian_, address wrappedNative_, address stablecoin_, uint256 wrappedCap, uint256 stableCap) {
        if (
            guardian_ == address(0) || wrappedNative_.code.length == 0 || stablecoin_.code.length == 0
                || wrappedNative_ == stablecoin_ || wrappedCap == 0 || stableCap == 0
                || wrappedCap > uint256(int256(type(int128).max)) || stableCap > uint256(int256(type(int128).max))
        ) revert InvalidConfig();
        guardian = guardian_;
        wrappedNative = wrappedNative_;
        cap[wrappedNative_] = wrappedCap;
        cap[stablecoin_] = stableCap;
    }

    function setPaused(bool value) external {
        if (msg.sender != guardian) revert InvalidConfig();
        paused = value;
        emit PauseChanged(value);
    }

    event PauseChanged(bool paused);
}
