# New Year's party 2027

An all-day show for the TV on New Year's Eve: photos and videos from celebrations around the world, a live map of where it is midnight, facts, news, your guests' pictures and greetings, and a spoken countdown. Each guest designs a firework on their phone, and at midnight they all go off on the big screen.

English and Swedish. The download is about 750 MB, most of it pictures and video. No accounts and nothing to install except [Node.js](https://nodejs.org) 20 or newer.

*Svensk snabbstart: installera Node.js, kör `start.bat` (Windows) eller `./start.sh` (Mac, Linux) och klicka på flaggan uppe till höger för att byta språk.*

> [!WARNING]
> **For your own local network only. Do not put this on the internet.** It is made for a party at home, on wifi you trust. There is no encryption, so passwords, photos and greetings travel in plain text, and anyone who can open the address sees the show without a password. Do not forward a port to it in your router, and do not run it on a public server or behind a public tunnel.

![Midnight on the TV: 2027, Happy new year, and the guests' fireworks over a city](docs/midnight.jpg)

| | |
|---|---|
| ![A red heart firework over the city with the name of the guest who made it](docs/guest-firework.jpg) | ![A world map with day and night, and where it is midnight](docs/map.jpg) |
| Each guest's firework, with their name | Where it is midnight right now |
| ![QR codes for the wifi and for joining](docs/join.jpg) | ![The admin page with remote control, screens and programme](docs/admin.jpg) |
| Two codes to scan: the wifi, then the party | The admin page |

<img src="docs/phone.jpg" width="260" alt="The party page on a phone, with a star-shaped firework being designed">

*Guests design their firework on the phone. The names, wifi and address in these pictures are made up. Photos behind them: [Tokyo by night](https://commons.wikimedia.org/wiki/File:Minato_City,_Tokyo,_Japan_%28Night%29-denoised.jpg) by David Kernan, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0), and [A sky full of peonies, Perth](https://commons.wikimedia.org/wiki/File:Australia_Day_2013_Perth_39.jpg) by Kaoz69, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0), as is the picture with the codes.*

## Start

On the computer connected to the TV:

| | |
|---|---|
| Windows | double-click `start.bat` |
| Mac, Linux | `./start.sh` |
| Any other way | `node start.js`, then open `http://localhost:2027/` |

The window prints the **guest password** and, the first time, the **admin password**. The start scripts open the show full screen in Chrome, Edge or Chromium with sound allowed. In any other browser, click once so that the browser lets the sound through. If the server ever stops by accident it is started again within seconds, and the screens reconnect by themselves. `Ctrl+C` stops it for real.

More screens can show the same party: open the computer's address on them, for example `http://192.168.1.20:2027/`.

## Before the guests arrive

1. **Run the test.** Press `S` on the screen and choose "Jump to 23:59". You get the last minute, the voice, the declaration and everyone's fireworks. Check the volume on the TV itself.
2. **Scan the QR code with a phone.** The phone has to be on the same wifi as the computer. If the page does not open, the computer's firewall is probably blocking Node.js, or the wifi is a guest network that keeps devices apart.
3. **Add your wifi** on the admin page, name and password. A QR code for it is then shown next to the one for joining, since phones have to be on the wifi first. If the show runs on this computer it appears by itself; for a TV with its own browser, press "Show the wifi code on this TV" on the admin page. Nobody else can read the password from the server, but everyone who can see the TV can use the code.
4. **Set your programme** on the admin page: drinks, dinner, speeches, toast, breakfast. Items marked "Announce" take over the screen with a chime and a voice, ten minutes ahead so that people can get ready ("Dinner in 10 minutes"). You choose how long before. If that moment is a full or half hour, or midnight somewhere in the world, the announcement moves a few minutes earlier, and two announcements never play at the same time.
5. **Turn off sleep and the screen saver** on the computer. On a Mac, `start.sh` keeps it awake by itself while the server runs. Keep it plugged in and the lid open.
6. **Turn on automatic time.** The countdown follows the computer's clock. The TV and the admin page warn you if it is wrong.

Tests stop by themselves, and are locked during the last five minutes before the real midnight.

### If phones cannot connect to a Mac

The firewall in macOS allows programs, not ports. If it is on, let Node.js through: choose *Allow* if macOS asks when the server starts, or go to System Settings → Network → Firewall → Options, add `node` and set it to *Allow incoming connections*. "Block all incoming connections" has to be off. The same in Terminal:

```
FW=/usr/libexec/ApplicationFirewall/socketfilterfw
sudo $FW --add "$(node -p process.execPath)"
sudo $FW --unblockapp "$(node -p process.execPath)"
```

This allows everything that runs with that copy of Node.js. After an update of Node.js you may have to do it again. To take it away, use `--remove` instead of `--add`.

## On the screen

| Key | |
|---|---|
| `S` | settings |
| `F` | full screen |
| `→` | next picture |
| `Esc` | leave test or demo mode |

Settings cover text size, language, sound, seconds per picture and video, where the timer sits, and what to show: everything shuffled, chosen categories, or just one (the fireplace, for example). **Demo mode** tours every kind of content in about four minutes, with made-up guests, and ends with the countdown.

### After midnight

When the fireworks on the screen are over, about five minutes past midnight, the evening plays again: the guests' pictures, videos and greetings in the order they came. It is shown once more at 00:40 and 01:40, for those who were outside. "Photo recap" on the admin page or in the settings starts it at any time, and you can turn it off in the settings.

At 00:30 everyone is gathered for a **group photo**, with 3-2-1 on the TV and a QR code for sending the picture. One of you takes it with a phone. Change the time under Programme on the admin page, start it at any time from there or from the settings, or turn it off. Pictures sent during the recap are shown straight after the one on the screen.

The timer and the QR codes move a few pixels every few minutes, and the codes in the corner are away one minute in four, so that they do not burn in.

### Flashing lights

The show warns when it starts, before videos with strong flashing, and five minutes and one minute before midnight. **Calmer mode** in the settings gives softer fireworks, one at a time, and leaves those videos out. Set it for every screen on the admin page; a TV that is off or offline at that moment picks it up when it comes back. Videos from guests, and ones you add yourself, are not checked: write `{"flash": true}` in `my video.mp4.json` next to a video to mark it.

## Guests: `/join`

Guests sign in with the guest password and can design a firework, send photos and short videos, write a greeting, prediction, resolution or best moment of the year, and vote. The row of emojis on the phone sends hearts, applause and cheers floating up across the TV straight away. Fireworks sent in after midnight go up at once. On the admin page you can put the password in the QR code, so that scanning is enough, and choose to approve everything before it is shown. The admin page then counts what is waiting and can approve it all at once. A firework goes off even if you have not got round to it, but without the guest's name. If you hide someone's firework it does not go off, and the name on their next one waits for your approval.

Photos and videos lose their hidden details, such as where they were taken, before they are stored. Files that cannot be read are refused. So are videos in a format the TV cannot show, and the guest is told: iPhones often film in HEVC, which many browsers lack. It is accepted when every connected TV can play it. Anyone who can open the show's address can see what is on the screen, without the password.

## Admin: `/admin`

Which TVs are connected and what they show, remote control for all screens, the programme, guest content, passwords, votes, settings for every screen, news feeds, and your own voice recording for the countdown.

**Download everything** gives you one zip with all photos, videos and greetings.

Forgot the password? Run `node server.js --reset-password` while the server is stopped.

## Your own pictures and videos

Put files in the folders under `data/extra/`, such as `pictures-highlights` or `videos-fireplace`, then choose "Reload screens" on the admin page. They are mixed in with the rest. A file name with spaces, such as `Ice swimming in March.jpg`, becomes the caption. JPEG, PNG, WebP, GIF, MP4 and WebM work. These files are shown as they are: hidden details such as location are not taken out.

### More videos

Crowds, countdowns and more fireworks from Wikimedia Commons, about twenty clips with captions and credits:

```
node tools/get-videos.js
```

If the server asks for a pause, the script waits. You can stop it and run it again; finished files are kept.

## Good to know

- Everything your party creates is stored in `data/`, which git ignores. To start over, stop the server and delete `data/party.json`, `data/party.json.bak` and the folder `data/uploads/`. Keep `data/extra/`: your own pictures and videos are there.
- The show works without internet, apart from the news.
- Guests have to be on the same wifi as the computer. Joining over mobile data would mean putting the show on the internet, which it is not made for: see the warning at the top.
- The news comes from public RSS feeds. Google's feed is meant for personal, non-commercial use; replace it on the admin page if you show this in public.
- The built-in voices are synthetic.
- Other options: `PORT`, `DATA_DIR`, `ADMIN_PASSWORD`, `GUEST_PASSWORD` and `BROWSER_PATH` as environment variables.
- Tests: `npm test`.

Pictures, videos, fonts and voices are openly licensed and listed in [CREDITS.md](CREDITS.md). The code is GPL-3.0.
