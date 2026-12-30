# The Windows version

The same game as in the browser, as a program of its own: it is installed like any other, starts from the start menu or the desktop, needs no internet, and lets a steering wheel push back.

## Installing it

1. Start `Pacific-Coast-Highway-Setup-<version>.exe`. It needs Windows 10 or 11 with 64 bits, about 400 MB of room, and no administrator.
2. Windows may say "Windows protected your PC", because the installer carries no paid signature. **More info**, then **Run anyway** goes on. Only do that with an installer that you have built
   yourself or that comes from a place you trust.
3. The game fills the screen. **Show in a window** in the menu changes that, and so does F11, or Alt and Enter. It is kept for the next time. **Quit**, below the controls in the menu, ends the game.

Settings and best results are kept in `%APPDATA%\Pacific Coast Highway`, apart from those of the browser. Uninstalling (Settings, Apps) leaves them there.

## A steering wheel that pushes back

1. Plug the wheel in and switch its base on. For a MOZA wheel it is best if MOZA Pit House has been started once and the wheel works there.
2. Start the game and press any button on the wheel. The game cannot use it before that.
3. The menu says above the controls what the game sees of your wheel. When it says **feedback is off**, let go of the wheel and click **Switch it on**. The wheel turns a little to both sides: so the
   game finds out how its motor works, and that it really does. That takes up to nine seconds. **Feel it** then shakes the wheel for a moment. This is needed only once.
4. Under **Change controls**, **Wheel and pedals**, there is a slider for how far your wheel turns: it should say what the wheel's own software says. **Feedback** sets how strong everything is, 80% to begin with, **Stiffness** how
   heavy the wheel is to turn and how firmly it returns to the middle, and **Road feel** how much the yellow line, gravel and sliding tires shake it.

### A profile for MOZA Pit House

[`windows/pit-house/Pacific-Coast-Highway-R5.mzpreset`](../windows/pit-house/Pacific-Coast-Highway-R5.mzpreset) sets an R5 up for this game. In Pit House 1.4 it is loaded on the page of the wheelbase, in the menu with
the three dots, **Import Preset**. It was built after a file that Pit House 1.4 has exported, and nobody has loaded it into version 2 so far. By hand it is this:

| In Pit House | Value | Why |
|---|---|---|
| Force Feedback Reversal | off | Otherwise the wheel runs away from the middle |
| Horizon compatibility mode | off | It is only for Forza. No profile holds it, so it has to be switched by hand |
| Maximum Steering Angle | 900° | The same number belongs into the game |
| Game Force Feedback Intensity, Maximum Output Torque Limit | 100% | How strong it is, the game decides |
| Wheel Spring | 0% | The game brings the wheel back to the middle by itself |
| Wheel Damper, Wheel Friction | 10%, 5% | More would swallow the road |
| Natural Inertia | 130 | |
| Equalizer | all at 100% | |
| Road Sensitivity | 10 | Where there is such a slider |

What you feel: the wheel comes back to the middle by itself as soon as you roll, the harder the faster and the sharper you drive. Just before the front tires let go it gets *lighter*: that is the sign to ease off. Then it also
shudders. Smooth asphalt is hardly felt, and an idling engine not at all. When a front tire comes onto the double yellow line the wheel rumbles, and gravel shakes it hard, anti-lock brakes hammer in it, and a hit
jerks it. Where the steering wheel of the vehicle comes to its end, the motor stops yours. The supercar gets heavier than the sedan when it is driven hard. While auto-drive steers, and in every menu, the wheel is slack.

| It does | What helps |
|---|---|
| nothing at all, though Forza Horizon can move the wheel | Turn off **Horizon compatibility mode** in MOZA Pit House. It is made for Forza, and keeps the force of all other games from the wheel |
| run to one side by itself instead of coming back | Click **Reverse it** under **Change controls**, **Wheel and pedals**. Mostly the game notices that by itself after a moment. It comes from a profile in Pit House that turns the force round |
| nothing at all | Click **Feel it** in the menu: the wheel has to shake. Close other games: a motor belongs to one program alone. Look in the wheel's own software whether its strength is at 0 |
| feel too light or too heavy | **Stiffness** under **Change controls**, **Wheel and pedals** |
| hardly shake on the yellow line or on gravel | Raise **Road feel**, and in MOZA Pit House "Road Sensitivity" to 8 or more: with a low number it swallows what the game sends |
| stop too early or too late | Set the slider for how far your wheel turns to the same number as in the wheel's own software: "Maximum Steering Angle" in Pit House |
| swing to and fro when you let go | Lower **Feedback**, or raise the damping in the wheel's own software |
| feel weak, though **Feedback** is at 100% | Raise the strength in the wheel's own software: in MOZA Pit House "Game Force Feedback Intensity" and "Maximum Output Torque Limit" can both be at 100% for an R5 |

How strong each vehicle is in the wheel stands in `src/config/physics.ts` under `rim`: once for all of them, and once for each vehicle.

### What keeps it safe

The motor is driven by a small program beside the game, `wheel-feedback.exe`. It never pushes before the direction has been tried out. It begins softly, and no force changes suddenly. It goes slack within
half a second when the game stops talking to it, whatever the reason, when you switch to another window, and at the end. A wheel that spins by itself is not driven any further, and one that has run to its end, because the force goes the wrong way round, is turned round by the program. Still: keep your thumbs out of the
spokes, and children and loose sleeves away from a strong wheel.

## If the picture stands still

If the game does not answer for twenty seconds, a window asks whether to wait or to start again on Low.

The game writes down how it is doing: which graphics card it draws with, which game controllers there are, how long pictures take, and whether the card, the page or the program for the wheel has stopped. That is `log.txt` in the folder
`%APPDATA%\Pacific Coast Highway`: press the Windows key and R, enter that, and there it is. Nothing of it leaves the computer unless you send it to somebody. It holds the names of the processor and of the graphics card,
and what the game was doing; nothing about you.

`windows/freezes.mjs` looks for such moments on one of GitHub's Windows machines (**Actions**, **Freezes on Windows**).

## Building it

```bash
npm run windows
```

makes `windows/out/Pacific-Coast-Highway-Setup-<version>.exe`, on Linux or on Windows. It needs, besides Node:

- a C compiler for Windows: `sudo apt install mingw-w64` on Ubuntu, or [WinLibs](https://winlibs.com/) on Windows;
- [NSIS](https://nsis.sourceforge.io/), which makes the installer: `sudo apt install nsis`, or its own installer on Windows.

It downloads Electron, the browser window around the game, and compares it with the checksum that Electron's makers have released (`windows/electron.json`).

GitHub does the same by itself after every change of the game, and then installs the result on a real Windows, starts the game, and takes it away again: see **Actions**, **Windows version**. The installer
lies there under **Artifacts**.

| File | What it is |
|---|---|
| `windows/main.cjs`, `preload.cjs` | The window, and the one door between the game and Windows |
| `windows/wheel/wheel.c`, `wheel.cjs` | The program for the motor, and what starts it |
| `src/input/WheelForce.ts` | What the game tells it, once per frame |
| `src/vehicles/parts/SteeringFeel.ts` | From the front tires to the driver's hands |
| `windows/diary.cjs`, `src/game/Health.ts` | The log |
| `windows/installer.nsi`, `build.mjs` | The installer |
| `windows/test.mjs`, `smoke.cjs`, `wheel/pretended.c` | The tests: on a real Windows, and with a wheel that is only pretended |

## Before you sell it

- **Sign it.** Without a code signing certificate Windows warns everybody who installs it.
- Nobody has tried the feedback with any wheel but the one that it was made for. It uses DirectInput, which Logitech, Thrustmaster and Fanatec wheels understand as well.
