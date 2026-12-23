# Development

## Run from source

Needs Node 22.12 or newer.

```bash
git clone https://github.com/Andy-Vilas/sonamp.git
cd sonamp
npm install
npm start
```

On Ubuntu, see [the sandbox note](TROUBLESHOOTING.md#it-doesnt-open-on-ubuntu). Options go after `--`, as in `npm start -- --host 192.168.1.20`.

Electron is the only dependency, and there is no build step for the code.

## How it fits together

```
speakers <-- HTTP/SOAP, port 1400 --> sonos/ <--> main.js <-- preload.js --> renderer/
```

| File | Job |
|---|---|
| `sonos/discovery.js` | Finds speakers: SSDP, then a scan of the local /24 |
| `sonos/soap.js`, `sonos/xml.js` | One UPnP call; a small XML reader |
| `sonos/controller.js` | All state and every command. No Electron in it |
| `main.js` | Window, settings, skins folder, native menus, IPC |
| `updater.js` | Finds, checks and installs a newer GitHub release |
| `preload.js` | The only functions the page can call |
| `renderer/skin.js` | Reads `.wsz` files, draws the skin's letters. Adapted from Soranix |
| `renderer/list.js` | The list that only draws visible rows |
| `renderer/app.js` | The interface |
| `packaging/` | `build.sh` makes the bundle, `install.sh` goes in it, `get.sh` is the one-command install |
| `renderer/style.css` | Winamp's layout, in its own pixels |

Things worth knowing before changing them:

- **Polling, not events.** The controller asks once a second. UPnP events need the speaker to connect back to the computer, which firewalls block.
- **Stale answers.** `epoch` goes up with every command. A poll that started before a command is thrown away, so sliders don't jump back.
- **Groups.** Playback commands go to the group's coordinator (`lead`). Room volume and tone go to the room itself.
- **The queue** loads in pages of 100, nearest to what is on screen first. A speaker needs about a second per 1000 songs.
- **Commands** from the page must be listed in `COMMANDS`. Add new ones there, with a test.

## Checks

| Command | What it does |
|---|---|
| `npm test` | Unit tests, against pretend speakers |
| `npm run ui-check` | Clicks through the real window, against pretend speakers |
| `npm run smoke` | Starts the app on your real speakers, read-only, and saves pictures. They show your rooms and music |
| `npm run screenshots` | Remakes `docs/images` from a made-up household |

The last three need no display.

## Build

`npm run dist` makes `dist/sonamp-<version>-linux-x64.tar.gz`. For a release, raise `version` in `package.json`, add it to `CHANGELOG.md`, run the checks, build, and attach the `.tar.gz` and `.sha256` files to a GitHub release tagged `v<version>`. Installed copies find it within a day.

## Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run ui-check`, and only add skins whose license allows sharing.
