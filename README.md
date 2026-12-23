<img src="icons/sonamp.svg" width="96" alt="">

# Sonamp

A Sonos controller for Linux that looks and works like classic Winamp. It wears real Winamp 2 skins and talks to your speakers directly over your home network: no account, no cloud.

![Sonamp showing the player, room mixer, queue and library](docs/images/library.png)

## What it does

- Plays, pauses, skips and seeks in any room, with shuffle and repeat
- Mixes your rooms on the equalizer's sliders, with bass and treble beside them
- Groups and ungroups rooms
- Shows and edits the Sonos queue, even with tens of thousands of songs
- Browses and searches the music share you have set up in Sonos, plus Sonos favorites and playlists
- Wears classic Winamp 2 skins (`.wsz`): four are included, and you can drop others on the window

| | | |
|---|---|---|
| ![Amber skin](docs/images/skin-amber.png) | ![Cherry skin](docs/images/skin-cherry.png) | ![Emerald skin](docs/images/skin-emerald.png) |

## Install

For 64-bit (x86-64) Linux. In a terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/Andy-Vilas/sonamp/main/packaging/get.sh | bash
```

Open **Sonamp** from the app menu. It installs in your home folder without sudo, so it also suits read-only systems such as Bazzite. On Ubuntu 23.10 or later, see [the sandbox note](docs/TROUBLESHOOTING.md#it-doesnt-open-on-ubuntu).

**Updates** come through the app: when there is a new version, its menu shows *Update to...*.

To install by hand, download and unpack the `.tar.gz` from [Releases](https://github.com/Andy-Vilas/sonamp/releases) and run its `install.sh`. [How to uninstall](docs/USER-GUIDE.md#uninstall).

You can also [run it from source](docs/DEVELOPMENT.md).

## Documentation

- [User guide](docs/USER-GUIDE.md): every window, button and key
- [Troubleshooting](docs/TROUBLESHOOTING.md): no speakers found, it doesn't open, and other problems
- [Development](docs/DEVELOPMENT.md): running from source, how the code fits together, tests and builds
- [Changelog](CHANGELOG.md)

## Limits

- The spectrum display is decorative, because Sonos doesn't share the sound it plays.
- You can't search inside Spotify and other streaming services. What they are playing can be controlled here, and Sonos favorites can be started.
- The panels are docked in one window. Wayland doesn't let apps position their own windows.
- It has been tried on Sonos S2 firmware with Play:1, Play:3 and Beam speakers. Reports about other models are welcome.

## Privacy

Sonamp collects nothing. It talks to devices on your local network, and once a day asks GitHub whether there is a new version. You can turn that off in the menu. Sonos speakers accept local commands without a password, so anyone on your network can control them, with or without Sonamp.

## Credits and license

[MIT](LICENSE). The skin reader and the bundled skins come from [Soranix](https://github.com/mixooo/Soranix), also MIT: see [LICENSE.soranix](LICENSE.soranix) and [skins/CREDITS.txt](skins/CREDITS.txt).

Sonamp is an independent project. It is not affiliated with or endorsed by Sonos, Inc. or the owners of Winamp, whose names and trademarks belong to them.
