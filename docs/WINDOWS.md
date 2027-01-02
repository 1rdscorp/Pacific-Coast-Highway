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

**In the 4x4s off the road** it does more, and that is meant to be. A rock or a ledge under one front wheel kicks the steering wheel to the side, a rut pulls at it, a side slope turns it a little downhill, and dirt and
gravel make it tremble. On rocks an R5 can come to all that it has, 5.5 N m. Level dirt is no heavier than asphalt, and a vehicle that stands does nothing. If it is too much: **Stiffness** turns down the kicks and pulls, and how
heavy the wheel is; **Road feel** the trembling; **Feedback** everything together. Whoever drives over rocks keeps the thumbs outside the rim, as in a real 4x4, and never hooked around a spoke: a kick can turn the wheel
faster than you let go. So far all this has only been tried with a pretended wheel. If a real one kicks too hard or too little, say so: the number is `rim.rocks.most` in `src/config/physics.ts`.

| It does | What helps |
|---|---|
| nothing at all, though Forza Horizon can move the wheel | Turn off **Horizon compatibility mode** in MOZA Pit House. It is made for Forza, and keeps the force of all other games from the wheel |
| run to one side by itself instead of coming back | Let go of it. The game notices that by itself, two or three seconds after the wheel has run away, and from then on it comes back. If it does not: **Reverse it** under **Change controls**, **Wheel and pedals**. It comes from a profile in Pit House that turns the force round |
| nothing at all | Click **Feel it** in the menu: the wheel has to shake. Close other games: a motor belongs to one program alone. Look in the wheel's own software whether its strength is at 0 |
| feel too light or too heavy | **Stiffness** under **Change controls**, **Wheel and pedals** |
| hardly shake on the yellow line or on gravel | Raise **Road feel**, and in MOZA Pit House "Road Sensitivity" to 8 or more: with a low number it swallows what the game sends |
| stop too early or too late | Set the slider for how far your wheel turns to the same number as in the wheel's own software: "Maximum Steering Angle" in Pit House |
| swing to and fro when you let go | Lower **Feedback**, or raise the damping in the wheel's own software |
| feel weak, though **Feedback** is at 100% | Raise the strength in the wheel's own software: in MOZA Pit House "Game Force Feedback Intensity" and "Maximum Output Torque Limit" can both be at 100% for an R5 |

How strong each vehicle is in the wheel stands in `src/config/physics.ts` under `rim`: once for all of them, and once for each vehicle.

### The switches of the 4x4s on the wheel

The SUV and the open 4x4 have seven switches that no car has: [CONTROLS.md](CONTROLS.md#in-the-4x4s). The game cannot know which buttons there are on the rim of a MOZA wheel, so at first all seven are only on the keyboard.
When you drive a 4x4 with the wheel for the first time, a message says where to change that:

1. Press Escape, then choose **Change controls** and **Wheel and pedals**. Further down is a list called **Only in the 4x4s**.
2. Click **No button** beside a switch, then press a button on the wheel. It works at once and is kept.
3. Not enough buttons? Keep one that does nothing yet for holding. Click **No button** beside a switch, hold that one, and press another one too: from then on the two together work the switch. Alone, the second one still
   does what it did before, and in the other vehicles nothing changes at all.

With one button for holding, nearly everything has a place. This is how the game does it on wheels whose buttons it knows:

| Switch | When you want it | Hold, and press |
|---|---|---|
| Drive: 2H, 4H, 4L | Before a trail, and before it gets steep | Direction pad up |
| Lockers | In 4L, before rocks, or when a wheel spins in the air | Direction pad right |
| Tire pressure | Before a trail, and again before the highway | Direction pad left |
| Hill descent control | In 4L, before a steep way down | Direction pad down |
| Winch: hook on, let go | When nothing else helps. Your hands stay on the wheel while it pulls | Any other button |
| Winch: pull in, let out | For as long as you hold them | Right paddle, left paddle |

Drive, lockers, tire pressure and the winch are the ones you will miss first. What you have given to a button in an older version of the game stays there.

### What keeps it safe

The motor is driven by a small program beside the game, `wheel-feedback.exe`. It never pushes before the direction has been tried out. It begins softly, and no force changes suddenly. It goes slack within
half a second when the game stops talking to it, whatever the reason, when you switch to another window, and at the end. A wheel that spins by itself is not driven any further, also when it spins outward because
the force goes the wrong way round. Such a wheel hardly gets faster than four turns a second, and two or three seconds after it has run away the program turns the force round and brings it back.

To tell such a wheel from one that you hold in a tight bend, the program asks the wheel, and that can be felt:

- The first two or three times that you hold it still beyond about 250 degrees, it gets light for a tenth of a second.
- If you press it against its very end, it pushes your way for a third of a second, twice at first and then every few seconds for as long as you press.
- Once the program has turned the force round, it does the same in the next bends, also at small angles, until it is sure. Only then the game remembers it for the next time.

That is no fault. If you hold on to a wheel with the force the wrong way round, it is found out in a tight bend, often within ten seconds; if your hands move a lot, or the wheel shakes in them, it can take
much longer. Letting go is the quickest way. All this has only been tried with pretended wheels, thousands of them. Still: keep your thumbs out of the spokes, and children and loose sleeves away from a strong
wheel.

## If the picture stands still

If the game does not answer for twenty seconds, a window asks whether to wait or to start again on Low.

The game writes down how it is doing: which graphics card it draws with, which game controllers there are, how long pictures take, and whether the card, the page or the program for the wheel has stopped. That is `log.txt` in the folder
`%APPDATA%\Pacific Coast Highway`: press the Windows key and R, enter that, and there it is. Nothing of it leaves the computer unless you send it to somebody. It holds the names of the processor and of the graphics card,
and what the game was doing; nothing about you.

After every change of the game GitHub looks for such moments on four of its own Windows machines, two for Medium and two for High (**Actions**, **Freezes on Windows**). `windows/freezes.cjs` plays there by itself. On one
of the two it goes from the start screen to a trail in the mode Off-Road, and then on the highway at every hour and in every weather. On the other it goes from the highway to the trails with both 4x4s, with the winch, a
river, and a change of the picture quality. Each time the game is as on a computer that has never seen it. `windows/freezes.mjs` prints what happened at each step, and `windows/standstills.mjs` says what counts as a failure:

- The picture has stood still: for 40 seconds anywhere, or in the middle of the drive for five seconds longer than two pictures take there.
- The game has asked for a shader in the middle of the drive. All of them have to be asked for at the start, or when there is another vehicle or another picture quality: there fog covers the page while one waits.
- Direct3D has worked on shaders for more than three seconds in the middle of the drive.
- Something has not been seen at all: dust, stones that the tires throw up, the winch hooked on, the vehicle in the water of the river. Or Windows has not written down what Direct3D did, from the first step to the last.

These machines have no graphics card. A picture takes half a second there on Medium and two seconds on High, so this tells what happens, and nothing about how fast the game is. All four are done after about twenty minutes.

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
| `windows/test.mjs`, `smoke.cjs`, `wheel/pretended.c`, `wheel/hours.c` | The tests: on a real Windows, with a wheel that is only pretended, and with hundreds of them, held by all kinds of hands for hours that pass in seconds |

## Before you sell it

- **Sign it.** Without a code signing certificate Windows warns everybody who installs it.
- Nobody has tried the feedback with any real wheel but the MOZA R5 that it was made for, and with that one only on the highway, in the vehicles of version 1.3.1. It uses DirectInput, which Logitech, Thrustmaster and
  Fanatec wheels understand as well.
