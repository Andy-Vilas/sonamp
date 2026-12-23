# Sonamp

A Winamp-style controller for Sonos speakers, for Linux. It talks to the speakers directly over your network: no account, no cloud.

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm start
```

Ubuntu 24.04 and later stop Electron's sandbox for apps started this way. If it ends with "The SUID sandbox helper binary... is not configured correctly", do this once after each `npm install`:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

If `npm install` ends with "Illegal instruction", the CPU lacks AVX (many virtual machines): Electron's unpacker needs it, Electron itself doesn't. Give the VM the host's CPU type.

If no speakers are found (they are on another subnet or VLAN): `npm start -- --host 192.168.1.20`, with the address of any one speaker. It is remembered.

## Install on Bazzite (or any 64-bit Linux)

`npm run dist` makes `dist/sonamp-<version>-linux-x64.tar.gz`, with everything in it. On the other computer:

```bash
tar xzf sonamp-*-linux-x64.tar.gz
./sonamp-*-linux-x64/install.sh
```

It installs in your home folder, without sudo or rpm-ostree, and appears in the app menu. Run a newer one's `install.sh` to update, or `install.sh --uninstall` to remove it.

## What does what

| Winamp | Sonamp |
|---|---|
| Title line | Room and song. Click it to pick another room |
| Volume | The whole group's volume |
| Equalizer | **Room mixer**: PREAMP is the group, then one slider per room (up to 8; dimmed names are outside this group), then bass and treble of the active room |
| ON / AUTO / PRESETS | Sound on or muted / loudness / group rooms |
| Playlist | The active room's Sonos queue. Double-click plays, Del removes, LIST OPTS clears or saves it |
| Eject | Library: favorites, playlists, your music share, search |

Double-clicking a song in the library adds it to the end of the queue and plays it. Only "Replace the queue" (right-click) empties the queue, after asking.

Keys: `Z X C V B` previous, play, pause, stop, next. `Space` play/pause, arrows volume and seek, `S` shuffle, `R` repeat, `L` library, `/` search, `1`-`9` rooms.

Skins: any classic Winamp 2 `.wsz`. Drop it on the window, or use the menu (top left, or right-click).

## Limits

- The spectrum animation is decorative. Sonos doesn't share the sound it plays. kbps, kHz and balance aren't available either.
- Streaming services: their songs play, pause and skip here, and Sonos favorites can be started. Searching inside Spotify and the like needs the Sonos app.

## Code

- `sonos/`: discovery, SOAP calls, and `controller.js` with all state and commands
- `renderer/`: `skin.js` reads skins, `list.js` is the long list, `app.js` the interface
- `main.js`, `preload.js`: window, settings, skins folder

`npm test` checks the Sonos side against pretend speakers. `npm run ui-check` clicks through the real window with them. `npm run smoke` looks at your real speakers without changing anything, and saves pictures.

## Credits

MIT. The skin reader and the bundled skins come from [Soranix](https://github.com/mixooo/Soranix) (MIT, see `LICENSE.soranix` and `skins/CREDITS.txt`). Not affiliated with Sonos or Winamp.
