# User guide

Sonamp always controls one **active room**. If that room is in a group, playback, volume and the queue are the whole group's.

![The player, room mixer and queue](images/player.png)

## Player

| Part | What it does |
|---|---|
| Title line | The active room, then the song. `+1` means one more room is grouped with it. Click to pick another room |
| Time | Click to switch between elapsed and remaining |
| Volume | The whole group's volume. The mouse wheel works anywhere on the player |
| Long slider | Seek. It jumps when you let go |
| Eject | Opens the library |
| Shuffle, repeat | Repeat goes off, all, one |
| EQ, PL | Show or hide the room mixer and the queue |
| O A I D V, left of the time | Menu, always on top, song details, size, animation |

Balance, kbps, kHz, mono and stereo are part of the skin's picture. Sonos has nothing to fill them with.

The menu is behind the top-left corner, or a right-click. It has rooms, grouping, skins, window size (1x, 2x, 3x), always on top and updates.

## Room mixer (the equalizer)

| Part | What it does |
|---|---|
| PREAMP | The group's volume |
| Sliders with room names | Each room's own volume, up to 8 rooms. Dimmed names are not in the active room's group. Point at a slider for the full name |
| BAS, TRE | Bass and treble of the active room |
| ON | Lit when there is sound. Click to mute the group |
| AUTO | Loudness of the active room |
| PRESETS | Group rooms: tick rooms to add them, or choose all rooms or only this one |

## Queue (the playlist)

Double-click a song to play it. Select with click, Ctrl-click, Shift-click or Ctrl+A.

| Button | What it does |
|---|---|
| ADD | Opens the library |
| REM | Removes the selected songs, or clears the queue |
| SEL | Selects all or none |
| MISC | Scrolls to the playing song |
| LIST OPTS | Removes, clears, or saves the queue as a Sonos playlist |

Drag the bottom-right corner to change the height. Long queues load the part you are looking at first; rows show `...` until they arrive.

The queue belongs to the speaker, so changes also show in the Sonos app. Clearing it, replacing it, or removing more than 20 songs asks first.

## Library

Favorites, Sonos playlists, and the artists, albums, genres, songs and folders of the music share set up in Sonos.

- **Double-click** a folder to open it, or a song to add it to the end of the queue and play it.
- **PLAY** does the same with everything selected, including whole albums or artists.
- **ENQUEUE** only adds.
- **Right-click** also offers *Replace the queue*.
- **Search** looks through artists, albums and songs. Press Enter to start.

A radio station plays directly and leaves the queue as it is.

## Keys

| Key | Action |
|---|---|
| `Z` `X` `C` `V` `B` | Previous, play, pause, stop, next |
| `Space` | Play or pause |
| `↑` `↓` or `+` `-` | Volume |
| `←` `→` | 5 seconds back or forward |
| `S` `R` | Shuffle, repeat |
| `L` | Library |
| `/` | Search the library |
| `1` to `9` | Pick a room, in alphabetical order |
| `Delete` | Remove the selected songs from the queue |
| `Enter`, `Backspace` | In the library: open, go back |

When a list has the keyboard, the arrow keys move through it.

## Skins

Drop a classic Winamp 2 skin (`.wsz`) on the window, or put it in the skins folder (menu > Skins > Open the skins folder). Winamp 3 and "modern" skins (`.wal`) don't work.

## Updates

Sonamp asks GitHub for a new version once a day and tells you in the title line. Choose *Update to...* in the menu: it downloads, installs and restarts. *Check for updates* looks right away, and *Check for updates daily* turns the daily check off.

## Where things are kept

Settings are in `~/.config/sonamp/settings.json`, and your own skins in `~/.config/sonamp/skins/`. Uninstalling leaves both.

## Uninstall

Close Sonamp, then:

```bash
rm -rf ~/.local/share/sonamp-app
rm -f ~/.local/bin/sonamp ~/.local/share/applications/sonamp.desktop ~/.local/share/icons/hicolor/*/apps/sonamp.{png,svg}
```

To remove your settings and skins too: `rm -rf ~/.config/sonamp`
