# Keyboard, gamepad and steering wheel

You can change every key and button, and how sensitive everything is: choose **Change controls** on the start screen, in the menu (Escape) or in
the help (H). Changes work at once and stay in your browser. Every page has a button that puts things back as they were.

The game always shows the keys or buttons of what you used last. Pick up a gamepad, and the messages say A instead of Space.

## Keyboard

| Key | Action |
|---|---|
| W, S or up, down | Accelerate, brake. To reverse, stop, then hold the brake |
| A, D or left, right | Steer |
| Space | Parking brake |
| E, Q | Shift up, down by hand. Standing still, Q selects reverse and E drive: see [Reverse by hand](#reverse-by-hand) |
| T | Automatic or manual shifting |
| X | Car: stability control on, off. Truck: anti-lock brakes and traction control |
| V | Truck: engine brake, three steps and off |
| G | Truck: let the trailer go |
| Z | Truck: mirrors on the screen |
| P | Auto-drive |
| R | Back onto the road |
| C | Next view: behind, driver's seat, hood, all around |
| 1, 2, 3, 4 | Driver's seat, hood, behind, all around |
| J, L, I, K | Look left, right, up, down. In the view from all around they turn the camera |
| O | Look back. In the truck the driver leans out of the window |
| +, - | Closer, further away in the view from all around |
| U | Speed, gauges and warning lamps on the screen: on, off |
| F | Free camera: driving keys to move, E and Q up and down, Shift for speed |
| N, B | Next, previous landmark |
| M, H, Escape | Route map, help, menu |
| F3 or the backquote key | Frame rate and the load on every tire |

Drag with the mouse to look around, and scroll to go closer or further away.

## Gamepad

Any gamepad that your browser knows works: Xbox pads and most others. Plug it in or connect it, then **press any button**. Browsers show a
gamepad only after that.

| Button | Action |
|---|---|
| Left stick | Steer |
| Right trigger, left trigger | Accelerate, brake. To reverse, stop, let go, then brake again |
| Right stick, right stick pressed | Look around, look back |
| A | Parking brake |
| B, X | Shift up, down |
| Y | Back onto the road |
| Right bumper | Next view |
| Left bumper | Truck: engine brake |
| Direction pad | Up: auto-drive. Right: automatic or manual. Left: let the trailer go. Down: mirrors in the truck, stability control in the car |
| Small left button, small right button | Route map, menu |

In the menus the direction pad or the left stick moves around, A chooses, B goes back and the bumpers turn the pages.

If the vehicle drifts to one side although you do not touch the stick, raise **Dead zone** on the Gamepad page. If it feels nervous, lower
**Steering**.

## Steering wheel and pedals

Plug the wheel in, start its maker's software if it has one, then **turn the wheel and press each pedal once**. The game knows the common wheels of
Logitech, Thrustmaster, Fanatec and MOZA by name. For any other wheel, and for one that does not work right, choose **Set it up step by step** on the
page **Wheel and pedals**: the game asks you to turn the wheel and press the pedals, and finds out by itself what is what.

- **How far it turns.** Set the same number of degrees in the game as in your wheel's own software. Around the middle the wheel in the vehicle then
  turns exactly as yours does. Towards the end it turns faster, so that you always reach the full lock: a car turns its steering wheel by
  970 degrees from one end to the other, this truck by 1,680.
- **Paddles** shift. Standing still, the left one selects reverse and the right one drive. Use the gas pedal to back up, as in a real vehicle. If you would
  rather stop and brake again, switch on **Reverse with the brake**.
- **The wheel does not push back.** Browsers have no common way to do that. Set a centering spring in the wheel's own software.
- A clutch pedal and a gear stick with its own gate are not used.
- **Logitech G29 and G923 for PlayStation:** if nothing moves, start Logitech G HUB and plug the wheel in again. If that does not help, set the switch on
  the wheel to PS3.
- **A wheel that the game takes for a gamepad:** choose **This is a steering wheel** on the Gamepad page.

Nobody has tried the game with a real wheel or gamepad yet: there were none where it was made. The numbers for the known wheels come from their
drivers and from people who have written down what their wheel reports. If yours behaves strangely, the step-by-step set-up is the way out.

## Reverse by hand

Standing still, shift down (Q, X on a gamepad, the left paddle) selects reverse and shift up selects drive. The pedals then do what they do in a
real vehicle: the gas pedal backs up, and the brake brakes. If you reverse with the brake instead, as on the keyboard, the brake key drives backward
and the accelerator key brakes.

## If something does not work

| What you see | What to do |
|---|---|
| The gamepad does not show up | Press a button on it, not only a stick. Click into the game first |
| It still does not show up | Close other programs that use it, such as a launcher that turns it into a mouse. Try Chrome or Edge |
| "This page may not see what is plugged in" | The page around the game does not allow it. Open the game in a tab of its own, or run it on your computer |
| A pedal is stuck at half | Press it once all the way down and let go. Some wheels tell nothing until a pedal has moved |
| Full gas without touching the pedal | Run the step-by-step set-up |
| My settings are gone | A private window forgets them when you close it. So does clearing your browsing data |

## For tuning and for more wheels

- Which key or button does what at first, the ranges of the sliders, dead zones and response curves: `src/config/controls.ts`.
- The known wheels, with the source of every number: `src/config/wheels.ts`. A line there is all that a new wheel needs.
- How quickly the hands turn that the game plays for keys and for a stick: `steering` under `sedan` and `truck` in `src/config/physics.ts`.
