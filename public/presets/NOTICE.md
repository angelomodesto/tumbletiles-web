# Preset configurations

The `.xml` files in this directory are board configurations from the TumbleTiles
project maintained by the Algorithmic Self-Assembly Research Group at UTRGV,
taken from the `Verification/` directory of:

https://github.com/ButterM-40/TumbleTiles

`ResetE2A.xml`, `ResetE2C.xml`, `ResetN2A.xml` and `ResetN2C.xml` are the boards in
that directory's `Reset Sequences/` folder (`E-2A.xml` and so on, renamed without the
hyphen). Each tilt sequence in `index.json` is the contents of the matching sequence
file there (`E-2A`, `E-2C`, `N-2A`, `N-2C`), copied unchanged.

The tilt sequence stored for `Cat` is not from that repository. The upstream folder has
none for it. It was found by a search with this project's own engine, one pixel at a time,
and it builds a 5 by 4 picture in the room on the right. A test replays it.

They are included so the simulator can reproduce the constructions used in the
research. All credit for these configurations belongs to their authors.

Note: at the time they were copied that repository carried no licence file, so
redistribution terms are not stated. If the authors would prefer these were not
included here, they will be removed.

`x-monotonc repcator.xml` from the same directory is not included. It was left out
when boards were capped at 100 by 100; the cap has since been removed.
