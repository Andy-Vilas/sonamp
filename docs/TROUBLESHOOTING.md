# Troubleshooting

## No speakers found

Sonamp first searches with SSDP. If nothing answers, which is common behind a firewall, it checks the addresses around its own. Give it about 10 seconds.

If that fails, find a speaker's address in the Sonos app (its system or "About" page) and test the connection:

```bash
curl -m 5 http://SPEAKER_ADDRESS:1400/xml/device_description.xml
```

- **It prints XML:** the speaker is reachable but on another subnet. Close Sonamp and give it the address once; it is remembered:
  ```bash
  ~/.local/bin/sonamp --host SPEAKER_ADDRESS
  ```
- **It prints nothing:** the computer can't reach the speaker. Look for guest Wi-Fi, client isolation, separate VLANs or a VPN. Sonamp needs outgoing TCP port 1400.

## It doesn't open on Ubuntu

Ubuntu 23.10 and later restrict the sandbox that Electron apps use. Started from a terminal, Sonamp then says "The SUID sandbox helper binary was found, but is not configured correctly". Fix it once with:

```bash
sudo chown root:root ~/.local/share/sonamp-app/chrome-sandbox
sudo chmod 4755 ~/.local/share/sonamp-app/chrome-sandbox
```

From source, the file is `node_modules/electron/dist/chrome-sandbox`.

Updates keep this, except when the helper itself changed. Sonamp then shows you the command again.

## It doesn't open, and it isn't that

Run `~/.local/bin/sonamp` in a terminal and read what it prints. If nothing happens at all, it may already be running: a second start only brings up the first window.

## The app menu shows no icon, or an old one

Update to 0.1.3 or later. Desktops remember icons, so log out and back in once if it is still wrong.

## An update fails

Nothing is changed until the download has been checked, so the installed version keeps working. Try again from the menu. "GitHub answered 403" means too many requests from your network: wait an hour. You can always update with the [install command](../README.md#install) instead.

## "Not possible right now"

The speaker refused. Usually there is nothing to skip to, or the source doesn't allow it: radio can't be seeked, and TV sound can't be paused.

## A favorite won't start

Some favorites are shortcuts into a streaming service that only the Sonos app can open. Sonamp says so in the title line.

## `npm install` ends with "Illegal instruction"

Electron's unpacker needs a CPU with AVX, which many virtual machines hide. Set the virtual machine's CPU type to "host".

## Starting over

Close Sonamp and delete `~/.config/sonamp/settings.json`.

## Reporting a problem

[Open an issue](https://github.com/Andy-Vilas/sonamp/issues) with your Linux distribution, speaker models, Sonamp version, and what the terminal printed. Remove addresses and names you don't want public.
