/*
 * Lets a steering wheel push back. Browsers have no way to its motor, so the Windows program of the game starts this one beside itself and tells it, line by line, what to do.
 * It uses DirectInput, the way in which Windows has always done force feedback: MOZA, Logitech, Thrustmaster, Fanatec and others understand it.
 *
 * It hears (numbers with a point, "." and not ","):
 *   open <maker> <model> [<by>]        looks for this wheel (USB numbers, four hexadecimal digits each) and takes hold of its motor. `by`: how to push it, as `try` has found out
 *   force <sign> <ms> <friction> <damper> <stiffness> <place> <stop> <hard> <gives> <f1> [<f2> ...]
 *                                      what to do in the next `ms` milliseconds: forces from -1 (all to the left) to 1 (all to the right), evenly spaced. `friction` holds against any movement
 *                                      and `damper` the more the faster it turns, per turn in a second, both as a share of all. The forces belong to a wheel that is at `place`, -1 to 1; for
 *                                      each 1 further they are to be less by `stiffness`. Every word is some hundredths of a second old when it gets here, and that makes up for it. `sign` is 1, or -1 for a motor that works the other way round.
 *                                      At `stop`, 0 to 1, to either side, the wheel meets a wall: up to `hard` of all the force, within `gives` more of its way. 0: there is none
 *   look                               tells what game controllers there are, also those that the browser part does not show yet
 *   try                                finds out both: it turns the wheel a little to one side and to the other, and sees whether it follows. If not, it pushes in another way (WAYS below)
 *   shake                              shakes it for a moment, so that the player can feel that it works
 *   slack                              no force at all
 *   close                              lets go of it and ends. So does the end of the input: if the game is gone, so is the force
 * and says:
 *   seen <maker> <model> <1 or 0> <name>, ... looked    one line for each; 1: it has a motor
 *   open <name>, none, lost, back      this wheel is held; there is none that can push back; it has been pulled out; it is there again
 *   tried 1 <by>, tried -1 <by>, tried 0   what `try` has found. 0: it has not moved. "tried busy": somebody is turning it
 *   turned                             the motor works the other way round than the game believes: it has driven the wheel to its end instead of bringing it back. From now on `sign` is taken the other way
 *                                      round, until the wheel is opened again. Said once more, it has been a mistake, and all is as before
 *   sure                               the wheel has shown in the next bends that it was right to turn it round. Only now it is worth remembering
 *   doing <most> <mean> <place> <hr> <plays>   every other second while it pushes, for the log: per cent of all the force, where the wheel is, and what Windows says to it
 *   state <flags> <axes>               what Windows says about the motor once it is held
 *   error <number> <where>
 *
 * What keeps it safe is in here and not in the game, because it must work when the game does not: forces begin softly and never jump, the wheel goes slack when no word has come for a moment,
 * and a wheel that spins by itself is not driven any further, whichever way its motor works.
 */
#define COBJMACROS
#define CINTERFACE
#define INITGUID
#define DIRECTINPUT_VERSION 0x0800
#define _WIN32_WINNT 0x0601
#include <windows.h>
#include <initguid.h>
#include <dinput.h>
#include <math.h>
#include <mmsystem.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* The motor is told so often, seconds. */
#define STEP 0.004
/* Without a new word the last force stays for so long, and is gone after so much more, seconds. */
#define HOLDS 0.12
#define FADES 0.15
/* From slack to full force it takes so long, seconds; and no force changes faster than this, all of it in so many seconds. */
#define WAKES 0.8
#define SWING 0.014
/* A wheel that turns this fast, turns per second of a 900 degree wheel, and is being pushed on, gets less, and nothing at twice the speed. */
#define SPINS 1.6
/* One that flies outward against the force, as it does when the motor works the other way round, gets less from this speed on, and nothing when it is a third faster. Only very quick hands turn it like that;
   when the motor is known to be right it was them, and they are to feel what they always feel: then it begins at the second number, which they do not reach. And one that was faster than the third when it went
   through the middle has been whirled, or thrown back by its other end. It is held back as ever, or a right one that somebody lets go of would fly to and fro between its ends. */
#define FLIES 2.4
#define FLICKS 3
#define CROSSES 1
/* Speeds below which friction fades in, so that it does not chatter; and how long the speed of the wheel is averaged, seconds. */
#define CREEPS 0.025
#define SMOOTH 0.012
/*
 * A motor that works the other way round drives the wheel to its end instead of bringing it back. Hands that hold the wheel in a hairpin look the same: it is far out, it lies still, and the force
 * does not bring it back. So the wheel is asked who pushes it outward, in one of three ways:
 *   it lies far out           The force is taken away for a moment. If the wheel moves on outward, hands were holding it against the force: the motor is right. If it comes inward, and goes out again
 *                             as soon as the force is back, the motor is wrong.
 *   it lies at its very end   Without the force nothing would move there, whoever it was. So it is pushed outward, where it cannot go any further. If it does not move, the motor is right. If it comes
 *                             in, and goes out to its end again when it is pushed inward, the motor is wrong. A light wheel is quick at both, and a heavy one slow at both.
 *   it has flown there        Nothing is done to it: the end throws it back by itself. If it goes out to its end again, against the force, the motor is wrong. If it stays there it is pushed like any other.
 * If it gets faster on its way in, it follows the force, or a hand: that is no answer, and nothing may drive it on. A right wheel would fly to the other end.
 * Hands that correct something in the same moment make an answer, too. So it is only asked when the wheel has lain quite still, and only what comes as quickly as a motor does it is an answer. And one
 * answer is none. RIGHT times in a row, and nobody asks any more. WRONG times in a row, without having been on the other side between them, and the motor is turned round; what is asked after that counts
 * anew, and already at small angles, so that a mistake is found out in the next bends. Once it is sure the program says so.
 * A motor that is known to be right is asked again when the wheel has been pressed against its end for long, and when it has flown there: somebody can reverse it in the program of its maker. Then one
 * answer is enough to confirm it.
 *
 * Not every base has an end of steel. With many the motor makes the end, and the wheel can fly on for a whole turn. Windows says 1 all the while: a wheel in the air looks there as if it lay still, and so
 * does one that hands turn to and fro. So what counts is how fast it was when it was last seen, and it has to lie there for longer.
 *
 * How far out it has to be, and until it is sure that it was right to turn it round; how hard it is pulled back in vain, and how steadily: a rock that has just kicked the wheel would answer for it. Gravel
 * only shakes it, so that is an average over so many seconds. For so long, seconds, and at its end. So long it is left alone after no answer, and at its end when the motor is known to be right.
 */
#define ASTRAY_AT 0.55
#define ASTRAY_SOON 0.1
#define ASTRAY_PULL 0.2
#define ASTRAY_STEADY 0.15
#define ASTRAY_SHAKES 0.06
#define ASTRAY_FOR 0.25
#define ASTRAY_LIES 0.4
#define ASTRAY_AGAIN 4
/* So far it has to move to count, as a share of its way; before that it lies still. The force is away for so long at the most; what moves sooner than this was not the motor; and so soon it has to go out
   again, seconds. */
#define ASTRAY_MOVES 0.0025
#define ASTRAY_EASES 0.14
#define ASTRAY_LATE 0.02
#define ASTRAY_BACK 0.3
/* From this share of its way on it lies at its very end: some never come to 1. When the motor is known to be right, only from the second number on; and from the third on Windows does not see it any more. */
#define ASTRAY_END 0.97
#define ASTRAY_STOP 0.99
#define ASTRAY_LOST 0.998
/* How hard it is pushed outward there, and how quickly that grows, per second. How far it has to come in, and not later than this, seconds; and it has to be back at its end before it has taken so many times
   as long. So long the force from before may still move it, seconds. If it gets faster inward by so many turns per second after that, it follows the new one. */
#define ASTRAY_PUSH 0.35
#define ASTRAY_GROWS 4
#define ASTRAY_COMES 0.008
#define ASTRAY_TRIES 0.35
#define ASTRAY_TIMES 3
#define ASTRAY_SETTLES 0.06
#define ASTRAY_FOLLOWS 0.2
/* It has flown there if it was faster than this when it came to its end, turns per second. So soon it has to be thrown back, and to be at its end again, seconds: a heavy wheel takes its time. */
#define ASTRAY_FLEW 2
#define ASTRAY_THROWS 0.6
#define ASTRAY_RETURNS 1.2
/* Answers in a row. */
#define RIGHT -2
#define WRONG 3
/* The wall at the end of the way: so much of all the force for each turn per second. */
#define WALL 1.2
/* `try`: the force grows by so much per second up to the most, until the wheel has moved by this share of its way to one side. */
#define TRY_GROWS 0.22
#define TRY_MOST 0.45
#define TRY_MOVES 0.008
/*
 * How a wheel is told to push to the side differs, and one that is told in the wrong way does nothing at all, without a complaint: 0 along its only axis without a direction, as SDL and most
 * simulators do it; 1 the same with a direction; 2 in the plane of two axes, 90 degrees.
 */
#define WAYS 3
#define TURNS 1.25 /* from the middle to one side, turns: 450 degrees */
#define MOST 10000.0
#define SAMPLES 16 /* and nine numbers before them */

static HANDLE out, lock;
static HWND window;
static void say(const char *text) {
  DWORD n;
  char line[400];
  int long_ = snprintf(line, sizeof line, "%s\n", text);
  if (long_ > (int)sizeof line - 1) long_ = sizeof line - 1;
  WriteFile(out, line, (DWORD)long_, &n, NULL);
}
static void trouble(HRESULT hr, const char *where) {
  char text[100];
  snprintf(text, sizeof text, "error %08lx %s", (unsigned long)hr, where);
  say(text);
}

/* ------------------------------------------------------------------------ what the game wants: written by the thread that reads, under `lock` */
static struct {
  int open, closing, trying, looking, shaking, by;
  unsigned maker, model;
  double sign, friction, damper, stiffness, place, stop, hard, gives, lasts, force[SAMPLES];
  int count, fresh, slack;
} wish = { .sign = 1, .slack = 1 };

static double number(char **at) {
  char *end;
  double v = strtod(*at, &end);
  if (end == *at || !isfinite(v)) v = 0;
  *at = end;
  return v;
}
static double within(double v, double low, double high) { return v < low ? low : v > high ? high : v; }

static void obey(char *line) {
  char *at;
  WaitForSingleObject(lock, INFINITE);
  if (!strncmp(line, "open ", 5)) {
    wish.maker = strtoul(line + 5, &at, 16);
    wish.model = strtoul(at, &at, 16);
    wish.by = (int)within(number(&at), 0, WAYS - 1);
    wish.open = 1;
    wish.slack = 1;
  } else if (!strncmp(line, "force ", 6)) {
    at = line + 6;
    wish.sign = number(&at) < 0 ? -1 : 1;
    wish.lasts = within(number(&at) / 1000, 0.001, 0.1);
    wish.friction = within(number(&at), 0, 0.5);
    wish.damper = within(number(&at), 0, 4);
    wish.stiffness = within(number(&at), 0, 20);
    wish.place = within(number(&at), -1, 1);
    wish.stop = within(number(&at), 0, 1);
    wish.hard = within(number(&at), 0, 1);
    wish.gives = within(number(&at), 0.004, 0.2);
    wish.count = 0;
    while (*at && wish.count < SAMPLES) {
      char *before = at;
      double v = number(&at);
      if (at == before) break;
      wish.force[wish.count++] = within(v, -1, 1);
    }
    wish.fresh = 1;
    wish.slack = 0;
  } else if (!strcmp(line, "slack")) wish.slack = 1;
  else if (!strcmp(line, "try")) wish.trying = 1;
  else if (!strcmp(line, "look")) wish.looking = 1;
  else if (!strcmp(line, "shake")) wish.shaking = 1;
  else if (!strcmp(line, "close")) wish.closing = 1;
  ReleaseMutex(lock);
}

static DWORD WINAPI hear(void *none) {
  HANDLE in = GetStdHandle(STD_INPUT_HANDLE);
  char text[512], line[512];
  int n = 0;
  DWORD got;
  (void)none;
  while (ReadFile(in, text, sizeof text, &got, NULL) && got) {
    for (DWORD k = 0; k < got; k++) {
      if (text[k] == '\n') {
        if (n && line[n - 1] == '\r') n--;
        line[n < 511 ? n : 511] = 0;
        if (n < 511) obey(line); /* longer ones make no sense */
        n = 0;
      } else if (n < 511) line[n++] = text[k];
    }
  }
  strcpy(line, "close");
  obey(line);
  return 0;
}

/* ------------------------------------------------------------------------ the wheel */
static IDirectInput8W *input;
static IDirectInputDevice8W *wheel;
static IDirectInputEffect *effect;
static DICONSTANTFORCE constant;
static DWORD axis;
static int by, axes_with_motor;
static HRESULT told_last;
static GUID found;
static int any_of_maker;
static char name[200];
/* Those with a motor, and how many there are. */
static GUID motors[SAMPLES];
static int with_motor;
static HRESULT said;

static BOOL CALLBACK look(const DIDEVICEINSTANCEW *d, void *exact) {
  if (LOWORD(d->guidProduct.Data1) != wish.maker || (*(int *)exact && HIWORD(d->guidProduct.Data1) != wish.model)) return DIENUM_CONTINUE;
  found = d->guidInstance;
  any_of_maker = 1;
  WideCharToMultiByte(CP_UTF8, 0, d->tszProductName, -1, name, sizeof name, NULL, NULL);
  return DIENUM_STOP;
}
static BOOL CALLBACK count(const DIDEVICEINSTANCEW *d, void *last) {
  if (with_motor < SAMPLES) motors[with_motor++] = d->guidInstance;
  if (last) {
    found = d->guidInstance;
    WideCharToMultiByte(CP_UTF8, 0, d->tszProductName, -1, name, sizeof name, NULL, NULL);
  }
  return DIENUM_CONTINUE;
}
static BOOL CALLBACK describe(const DIDEVICEINSTANCEW *d, void *none) {
  char text[300], called[200] = "";
  int k, pushes = 0;
  (void)none;
  for (k = 0; k < with_motor; k++) pushes |= IsEqualGUID(&motors[k], &d->guidInstance);
  WideCharToMultiByte(CP_UTF8, 0, d->tszProductName, -1, called, sizeof called, NULL, NULL);
  snprintf(text, sizeof text, "seen %04x %04x %d %s", LOWORD(d->guidProduct.Data1), HIWORD(d->guidProduct.Data1), pushes, called);
  say(text);
  return DIENUM_CONTINUE;
}
static void tell_all(void) {
  with_motor = 0;
  IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, count, NULL, DIEDFL_ATTACHEDONLY | DIEDFL_FORCEFEEDBACK);
  IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, describe, NULL, DIEDFL_ATTACHEDONLY);
  say("looked");
}
/* The axis with the motor: the one that turns the wheel, if there are several. */
static BOOL CALLBACK motor(const DIDEVICEOBJECTINSTANCEW *o, void *axes) {
  if (!(o->dwFlags & DIDOI_FFACTUATOR)) return DIENUM_CONTINUE;
  if (!(*(int *)axes)++ || IsEqualGUID(&o->guidType, &GUID_XAxis)) axis = o->dwOfs;
  return DIENUM_CONTINUE;
}

static void drop(void) {
  if (effect) {
    IDirectInputEffect_Stop(effect);
    IDirectInputEffect_Unload(effect);
    IDirectInputEffect_Release(effect);
  }
  if (wheel) {
    IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_RESET);
    IDirectInputDevice8_Unacquire(wheel);
    IDirectInputDevice8_Release(wheel);
  }
  effect = NULL;
  wheel = NULL;
}

static void property(REFGUID which, DWORD value) {
  DIPROPDWORD p = { { sizeof p, sizeof p.diph, 0, DIPH_DEVICE }, value };
  IDirectInputDevice8_SetProperty(wheel, which, &p.diph);
}

/* The one effect that is used: a constant force, whose strength is changed all the time. */
static HRESULT make(void) {
  DWORD axes[2] = { axis, axis == DIJOFS_Y ? DIJOFS_X : DIJOFS_Y };
  LONG way[2] = { by == 0 ? 0 : by == 1 ? 1 : 9000, 0 };
  DIEFFECT e = { .dwSize = sizeof e, .dwFlags = (by == 2 ? DIEFF_POLAR : DIEFF_CARTESIAN) | DIEFF_OBJECTOFFSETS, .dwDuration = INFINITE, .dwGain = DI_FFNOMINALMAX, .dwTriggerButton = DIEB_NOTRIGGER,
    .cAxes = by == 2 ? 2 : 1, .rgdwAxes = axes, .rglDirection = way, .cbTypeSpecificParams = sizeof constant, .lpvTypeSpecificParams = &constant };
  if (effect) {
    IDirectInputEffect_Stop(effect);
    IDirectInputEffect_Unload(effect);
    IDirectInputEffect_Release(effect);
    effect = NULL;
  }
  constant.lMagnitude = 0;
  return IDirectInputDevice8_CreateEffect(wheel, &GUID_ConstantForce, &e, &effect, NULL);
}

static HRESULT start(void) {
  HRESULT hr = IDirectInputDevice8_Acquire(wheel);
  if (FAILED(hr)) return hr;
  IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_RESET);
  IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_SETACTUATORSON);
  /* after the reset and not before: it takes the strength of the motor back to what the wheel begins with, and that can be nothing */
  property(DIPROP_FFGAIN, DI_FFNOMINALMAX);
  property(DIPROP_AUTOCENTER, DIPROPAUTOCENTER_OFF);
  hr = make();
  return FAILED(hr) ? hr : IDirectInputEffect_Start(effect, 1, 0);
}

static int take(void) {
  HRESULT hr;
  const char *where = "device";
  int exact = 1, axes = 0;
  drop();
  any_of_maker = 0;
  IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, look, &exact, DIEDFL_ATTACHEDONLY | DIEDFL_FORCEFEEDBACK);
  exact = 0; /* the base may have another number than the part that the browser sees */
  if (!any_of_maker) IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, look, &exact, DIEDFL_ATTACHEDONLY | DIEDFL_FORCEFEEDBACK);
  if (!any_of_maker) { /* the browser part may call it by another number, or by none: if there is only one with a motor, that is the one */
    with_motor = 0;
    IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, count, &exact, DIEDFL_ATTACHEDONLY | DIEDFL_FORCEFEEDBACK);
    if (with_motor != 1) return 0;
  }
  hr = IDirectInput8_CreateDevice(input, &found, &wheel, NULL);
  if (SUCCEEDED(hr)) {
    where = "format";
    hr = IDirectInputDevice8_SetDataFormat(wheel, &c_dfDIJoystick2);
  }
  /* a motor belongs to one program alone; `background`, because the window in front is that of the game */
  if (SUCCEEDED(hr)) {
    where = "level";
    hr = IDirectInputDevice8_SetCooperativeLevel(wheel, window, DISCL_EXCLUSIVE | DISCL_BACKGROUND);
  }
  if (SUCCEEDED(hr)) {
    DIPROPRANGE range = { { sizeof range, sizeof range.diph, 0, DIPH_DEVICE }, -32768, 32767 };
    axis = DIJOFS_X;
    IDirectInputDevice8_EnumObjects(wheel, motor, &axes, DIDFT_AXIS);
    IDirectInputDevice8_SetProperty(wheel, DIPROP_RANGE, &range.diph);
    property(DIPROP_DEADZONE, 0);
    property(DIPROP_AUTOCENTER, DIPROPAUTOCENTER_OFF); /* the spring of the driver, which knows nothing of the road */
    where = "start";
    axes_with_motor = axes;
    for (by = wish.by, hr = start(); FAILED(hr) && hr != DIERR_OTHERAPPHASPRIO && by < WAYS - 1;) by++, hr = start(); /* this one cannot be told in that way */
  }
  if (SUCCEEDED(hr)) {
    char text[80];
    DWORD state = 0;
    IDirectInputDevice8_GetForceFeedbackState(wheel, &state);
    snprintf(text, sizeof text, "state %lx %d", (unsigned long)state, axes_with_motor);
    say(text);
    return said = 0, 1;
  }
  if (hr != said) trouble(hr, where); /* it is tried again every other second */
  said = hr;
  drop();
  return 0;
}

/* Where the wheel is, -1 to 1. False if it is not there. */
static int where_is(double *at) {
  DIJOYSTATE2 s;
  IDirectInputDevice8_Poll(wheel);
  if (FAILED(IDirectInputDevice8_GetDeviceState(wheel, sizeof s, &s))) return 0;
  *at = *(LONG *)((char *)&s + (axis < sizeof s ? axis : 0)) / 32768.0;
  return 1;
}

static double seconds(void) {
  static LARGE_INTEGER each;
  LARGE_INTEGER now;
  if (!each.QuadPart) QueryPerformanceFrequency(&each);
  QueryPerformanceCounter(&now);
  return (double)now.QuadPart / (double)each.QuadPart;
}

static struct { double at, speed, crossed, force, awake, from, since, sign, friction, damper, stiffness, place, stop, hard, gives, lasts, list[SAMPLES]; int count; } now_;

/* For the log. */
static struct { double since, most, sum; int n; } report;

static int push(double force) {
  static double checked;
  static DWORD playing;
  LONG now = (LONG)lround(within(force, -1, 1) * MOST);
  HRESULT hr = DI_OK;
  DIEFFECT e = { .dwSize = sizeof e, .dwFlags = (by == 2 ? DIEFF_POLAR : DIEFF_CARTESIAN) | DIEFF_OBJECTOFFSETS, .cbTypeSpecificParams = sizeof constant, .lpvTypeSpecificParams = &constant };
  if (!effect) return 0;
  if (labs(now - constant.lMagnitude) >= 8 || (!now && constant.lMagnitude)) {
    constant.lMagnitude = now;
    hr = IDirectInputEffect_SetParameters(effect, &e, DIEP_TYPESPECIFICPARAMS);
    /* some drivers cannot change an effect while it plays */
    if (hr == (HRESULT)DIERR_EFFECTPLAYING) hr = IDirectInputEffect_SetParameters(effect, &e, DIEP_TYPESPECIFICPARAMS | DIEP_START);
    if (FAILED(hr) && hr != told_last) trouble(hr, "push");
    told_last = hr;
  }
  checked += STEP;
  if (checked > 0.5) { /* some drivers stop everything when another program has had the wheel */
    checked = 0;
    if (SUCCEEDED(IDirectInputEffect_GetEffectStatus(effect, &playing)) && !(playing & DIEGES_PLAYING)) hr = IDirectInputEffect_Start(effect, 1, 0);
  }
  report.most = fmax(report.most, fabs(force)), report.sum += fabs(force), report.n++;
  if (seconds() - report.since > 2) {
    char text[100];
    snprintf(text, sizeof text, "doing %.0f %.0f %.3f %lx %d", report.most * 100, report.sum / report.n * 100, now_.at, (unsigned long)told_last, (int)(playing & DIEGES_PLAYING));
    if (report.most > 0) say(text);
    report.since = seconds(), report.most = report.sum = 0, report.n = 0;
  }
  return SUCCEEDED(hr);
}

/* ------------------------------------------------------------------------ what it does in every step */

static struct { int stage, ways; double from, force, since, still, sign; } trial;

/* Whether the motor works the other way round: at the top under ASTRAY_ it says how that is found out. `answers`: so many in a row, below 0 that it is right, above 0 that it is wrong. `unsure`: it has been
   turned round, and nothing has confirmed that yet. `came`: how fast it went outward when it was last seen, and `drift`: how fast it went to the right when it was asked, turns per second. `back`: so soon it
   has to go out again, seconds. */
enum { WATCHING, EASED, PUSHED, THROWN, TOLD };
static struct { double since, rests, pull, mean, came, begun, from, drift, back; int side, stage, answers, unsure; } astray;
static int other_way = 1;

static void forget(void) {
  memset(&now_, 0, sizeof now_);
  now_.sign = 1;
  now_.since = -1e9;
}

/* A wheel of which nothing is known but what the game says. */
static void begin(double t) {
  forget();
  trial.stage = 0;
  other_way = 1;
  memset(&astray, 0, sizeof astray), astray.rests = t + 1;
}

/* The force that the game wants at this moment: from one of its numbers to the next, then the last one for a while, then nothing. */
static double wanted(double t) {
  double past = t - now_.since, share, last;
  int k;
  if (!now_.count) return 0;
  share = past / now_.lasts * now_.count;
  k = (int)share;
  last = now_.list[now_.count - 1];
  if (k < now_.count) return (k ? now_.list[k - 1] : now_.from) + (share - k) * (now_.list[k] - (k ? now_.list[k - 1] : now_.from));
  past -= now_.lasts + HOLDS;
  return past <= 0 ? last : last * within(1 - past / FADES, 0, 1);
}

/* It has not followed: in another way, if there is one left. */
static double next_way(double t) {
  if (++trial.ways >= WAYS) return say("tried 0"), trial.stage = 0;
  by = (by + 1) % WAYS;
  now_.force = 0; /* nothing of the old way may jerk in the new one */
  if (FAILED(start())) return next_way(t);
  trial.stage = 1, trial.force = 0, trial.since = trial.still = t;
  return 0;
}

/*
 * Turns the wheel a little to one side, then across to the other, and back to where it was. Only if it has followed twice, and there and back, the motor has done that: a hand on the wheel does not,
 * and neither does a wheel that is only trembling.
 */
static double attempt(double t) {
  double moved = now_.at - trial.from;
  if (trial.stage == 1) { /* it has to lie still first */
    if (fabs(now_.speed) > 0.02) trial.still = t;
    if (t - trial.still < 0.4) {
      if (t - trial.since > 3) say("tried busy"), trial.stage = 0;
      return 0;
    }
    trial.from = now_.at;
    trial.since = t;
    trial.stage = 2;
  } else if (trial.stage == 2) {
    trial.force = within((t - trial.since) * TRY_GROWS, 0, TRY_MOST);
    if (fabs(moved) > TRY_MOVES) {
      trial.sign = moved > 0 ? 1 : -1;
      trial.since = t;
      trial.stage = 3;
    } else if (t - trial.since > TRY_MOST / TRY_GROWS + 0.4) return next_way(t);
    return trial.force;
  } else if (trial.stage == 3) {
    double over = within((t - trial.since) * TRY_GROWS * 1.5, 0, fmin(TRY_MOST, trial.force * 1.3 + 0.05));
    if (moved * trial.sign < -TRY_MOVES) trial.stage = 4, trial.since = t;
    else if (t - trial.since > 2.5) return say("tried busy"), trial.stage = 0; /* a hand has turned it */
    return -over - trial.sign * within(0.4 * now_.speed, -0.3, 0.3); /* so that it does not swing far */
  } else {
    double back = within((t - trial.since) * TRY_GROWS * 1.5, 0, trial.force);
    if (moved * trial.sign > -TRY_MOVES / 2 || t - trial.since > 1.5) {
      char text[40];
      snprintf(text, sizeof text, "tried %d %d", trial.sign > 0 ? 1 : -1, by);
      say(text);
      trial.stage = 0;
      now_.sign = trial.sign, astray.answers = RIGHT; /* the surest answer there is */
      return 0;
    }
    return back - trial.sign * within(0.4 * now_.speed, -0.3, 0.3);
  }
  return 0;
}

static void ask(int stage, double t) {
  astray.stage = stage;
  astray.since = stage == WATCHING ? 0 : t;
  astray.from = now_.at;
  astray.drift = now_.speed;
}

/* The wheel has answered: 1 that the motor is wrong, -1 that it is right. */
static void answer(int says, double t) {
  astray.answers = (astray.answers * says > 0 ? astray.answers : 0) + says;
  ask(WATCHING, t);
  if (says < 0) now_.awake *= 0.4; /* the force comes back softly, so that hands do not feel a knock */
  if (astray.answers <= RIGHT && astray.unsure) astray.unsure = 0, say("sure");
  if (astray.answers < WRONG) return;
  other_way = -other_way;
  astray.answers = 0, astray.unsure = !astray.unsure;
  say("turned");
  now_.awake = 0; /* and softly again */
}

/* `force` is what the wheel is to feel, to the right. Gives back what it gets. */
static double watch(double t, double dt, double force) {
  double inward = -astray.side * force, out = now_.at * astray.side, moved = (now_.at - astray.from) * astray.side, spent = t - astray.since;
  int known = astray.answers <= RIGHT, end = (astray.stage == WATCHING ? out : fabs(astray.begun)) > ASTRAY_END;
  astray.mean += (inward - astray.mean) * within(dt / ASTRAY_SHAKES, 0, 1);
  if (out < ASTRAY_LOST) astray.came = now_.speed * astray.side;
  if (astray.stage == WATCHING) {
    if (out <= 0) { /* on the other side it counts anew */
      astray.side = now_.at > 0 ? 1 : -1, astray.since = 0;
      if (astray.answers > 0) astray.answers = 0;
    } else if (out >= ASTRAY_LOST && astray.came > ASTRAY_FLEW && inward > 0) {
      if (known) astray.answers = RIGHT + 1;
      ask(THROWN, t);
      astray.begun = astray.side, astray.came = 0;
    } else if (out < (known ? ASTRAY_STOP : astray.unsure ? ASTRAY_SOON : ASTRAY_AT) || astray.mean < ASTRAY_PULL || t < astray.rests) astray.since = 0;
    else if (!astray.since || fabs(astray.mean - astray.pull) > ASTRAY_STEADY || fabs(moved) > ASTRAY_MOVES) astray.since = t, astray.pull = astray.mean, astray.from = now_.at;
    else if (spent > (known ? ASTRAY_AGAIN : end ? ASTRAY_LIES : ASTRAY_FOR)) {
      if (known) astray.answers = RIGHT + 1;
      astray.begun = now_.at;
      ask(end ? PUSHED : EASED, t);
    }
    return force;
  }
  if (astray.stage == EASED) {
    double more = moved - astray.drift / TURNS * astray.side * spent; /* than it would have moved anyway */
    if (fmin(moved, more) > ASTRAY_MOVES) answer(-1, t);
    else if (fmax(moved, more) < -ASTRAY_MOVES) ask(spent > ASTRAY_LATE ? TOLD : WATCHING, t), astray.back = ASTRAY_BACK;
    else if (spent > ASTRAY_EASES) astray.rests = t + ASTRAY_AGAIN, ask(WATCHING, t);
    return 0;
  }
  if (astray.stage == PUSHED) {
    if (moved < -ASTRAY_COMES) ask(spent > ASTRAY_LATE ? TOLD : WATCHING, t), astray.back = ASTRAY_TIMES * spent;
    else if (spent > ASTRAY_TRIES) answer(-1, t);
    return astray.side * within(ASTRAY_GROWS * spent, 0, ASTRAY_PUSH);
  }
  if (astray.stage == THROWN) {
    if (moved < -ASTRAY_COMES) ask(TOLD, t), astray.back = ASTRAY_RETURNS;
    else if (spent > ASTRAY_THROWS) ask(astray.mean > ASTRAY_PULL ? PUSHED : WATCHING, t);
    return force;
  }
  if (end && spent < ASTRAY_SETTLES) astray.drift = now_.speed; /* the force is back: does it follow? */
  else if (end && (astray.drift - now_.speed) * astray.side > ASTRAY_FOLLOWS) return ask(WATCHING, t), force;
  if (moved < 0) astray.from = now_.at; /* or does it go out again, from where it has come furthest in? */
  if (end ? moved > ASTRAY_COMES / 2 && out > fabs(astray.begun) - ASTRAY_COMES / 2 : moved > ASTRAY_MOVES) answer(1, t);
  else if (spent > astray.back || out <= 0 || (moved > 0 && fmax(inward, astray.mean) < 0)) ask(WATCHING, t); /* too late, or the vehicle itself drives it outward */
  return end && inward < ASTRAY_PUSH ? -astray.side * ASTRAY_PUSH : force;
}

/* So that one can feel that it works: to and fro, eight times a second. */
static double shaken = -9;
static double shake(double t) { return fmod((t - shaken) * 8, 1) < 0.5 ? 0.35 : -0.35; }

static double decide(double t, double dt, int slack) {
  double force, hold, pace = fabs(now_.speed);
  if (trial.stage) return attempt(t);
  if (slack && t - shaken < 1.5) return shake(t);
  if (slack || t - now_.since > now_.lasts + HOLDS + FADES) {
    now_.awake = 0;
    now_.count = 0;
    astray.stage = WATCHING, astray.since = 0;
    return 0;
  }
  now_.awake = within(now_.awake + dt / WAKES, 0, 1);
  force = wanted(t);
  force -= within(now_.stiffness * (now_.at - now_.place), -0.5, 0.5);
  /* friction and damping are worked out here, where the wheel is known at this very moment: by way of the game they would come too late, and shake it instead of calming it */
  hold = now_.friction * tanh(now_.speed / CREEPS) + now_.damper * now_.speed;
  force -= within(hold, -0.9, 0.9);
  if (force * now_.speed > 0 && pace > SPINS) force *= within(2 - pace / SPINS, 0, 1);
  if (now_.stop > 0 && fabs(now_.at) > now_.stop) { /* the end of the way: worked out here for the same reason, a wall that comes late is a trampoline */
    double side = now_.at > 0 ? 1 : -1, deep = within((fabs(now_.at) - now_.stop) / now_.gives, 0, 1);
    force = within(force * (1 - deep), -1, 1) - side * now_.hard * deep;
    force -= within(WALL * now_.speed, -now_.hard, now_.hard) * (now_.speed * side > 0 ? 1 : deep); /* it swallows what runs into it, and does not throw it back */
  }
  if (now_.at * now_.speed > 0 && force * now_.speed < 0 && now_.crossed < CROSSES) force *= within(4 - 3 * pace / (astray.answers <= RIGHT ? FLICKS : FLIES), 0, 1);
  return watch(t, dt, within(force, -1, 1) * now_.awake);
}

/* What the game has said since the last step. */
static void learn(double t) {
  if (!wish.fresh) return;
  wish.fresh = 0;
  if (wish.sign != now_.sign) astray.answers = astray.unsure = 0; /* somebody has reversed it */
  now_.from = now_.count ? wanted(t) : 0;
  now_.count = wish.count;
  memcpy(now_.list, wish.force, sizeof wish.force);
  now_.lasts = wish.lasts, now_.friction = wish.friction, now_.damper = wish.damper, now_.stiffness = wish.stiffness, now_.place = wish.place, now_.stop = wish.stop, now_.hard = wish.hard, now_.gives = wish.gives, now_.sign = wish.sign, now_.since = t;
}

/* Every STEP: the wheel is at `at`. Gives back what the motor gets. */
static double step(double t, double dt, double at, int slack) {
  static double way = 1;
  double speed = (at - now_.at) * TURNS / dt, force, wants;
  now_.speed += (speed - now_.speed) * within(dt / SMOOTH, 0, 1);
  if (now_.at * at <= 0) now_.crossed = fabs(now_.speed);
  now_.at = at;
  force = decide(t, dt, slack);
  wants = trial.stage ? 1 : now_.sign * other_way;
  if (way != wants) force = 0; /* it only turns round while there is no force, or that would jump to the other side */
  now_.force += within(force - now_.force, -dt / SWING, dt / SWING);
  if (fabs(now_.force) < 0.005) way = wants;
  return now_.force * way;
}

int WINAPI WinMain(HINSTANCE me, HINSTANCE before, LPSTR how, int show) {
  WNDCLASSW kind = { .lpfnWndProc = DefWindowProcW, .hInstance = me, .lpszClassName = L"pch wheel" };
  HRESULT (WINAPI *create)(HINSTANCE, DWORD, REFIID, void **, IUnknown *);
  HMODULE library;
  double before_, looked = 0, begun_again = 0;
  int held = 0, wants = 0;
  HRESULT hr;
  (void)before, (void)show;
  out = GetStdHandle(STD_OUTPUT_HANDLE);
  lock = CreateMutexW(NULL, FALSE, NULL);
  /* the one that belongs to Windows, and no other that lies about; the test brings one of its own, with a wheel that is only pretended */
  library = !strncmp(how, "--test=", 7) ? LoadLibraryA(how + 7) : LoadLibraryExW(L"dinput8.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
  create = library ? (void *)GetProcAddress(library, "DirectInput8Create") : NULL;
  if (!create) return say("error 0 library"), 1;
  RegisterClassW(&kind);
  window = CreateWindowExW(0, kind.lpszClassName, L"", 0, 0, 0, 0, 0, NULL, NULL, me, NULL);
  hr = create(me, DIRECTINPUT_VERSION, &IID_IDirectInput8W, (void **)&input, NULL);
  if (FAILED(hr)) return trouble(hr, "input"), 1;
  CloseHandle(CreateThread(NULL, 0, hear, NULL, 0, NULL));
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
  timeBeginPeriod(1);
  forget();
  before_ = seconds();
  for (;;) {
    MSG m;
    double t = seconds(), dt = within(t - before_, 0.0005, 0.05), at;
    int slack, closing, opening, looking;
    before_ = t;
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m);

    WaitForSingleObject(lock, INFINITE);
    closing = wish.closing;
    opening = wish.open;
    wish.open = 0;
    looking = wish.looking;
    wish.looking = 0;
    slack = wish.slack;
    if (wish.trying) {
      wish.trying = 0;
      if (held) now_.count = 0, trial.stage = 1, trial.ways = 0, other_way = 1, astray.unsure = 0, trial.force = 0, trial.since = trial.still = t, trial.from = now_.at;
      else say("none");
    }
    if (wish.shaking) wish.shaking = 0, shaken = t;
    learn(t);
    ReleaseMutex(lock);

    if (closing) break;
    if (looking && !trial.stage && now_.force == 0) tell_all(); /* that may take a moment, in which nobody would tell the motor anything */
    if (opening) {
      begin(t);
      wants = 1;
      held = take();
      looked = t;
      if (held) {
        char text[220];
        snprintf(text, sizeof text, "open %s", name);
        say(text);
        if (where_is(&at)) now_.at = at;
      } else say("none");
    }
    if (held && !where_is(&at)) {
      held = 0;
      looked = t;
      forget();
      if (trial.stage) say("tried 0"), trial.stage = 0;
      say("lost");
    }
    if (!held && wants && t - looked > 2) { /* plugged in again, or switched on only now */
      looked = t;
      held = take();
      if (held) {
        astray.answers = 0, say("back"); /* who knows what it has been told meanwhile */
        if (where_is(&at)) now_.at = at; /* or it would seem to have jumped there */
      }
    }
    if (held) {
      if (!push(step(t, dt, at, slack)) && t - begun_again > 0.5) begun_again = t, (void)start(); /* where_is() finds out whether it is gone */
    }
    t = seconds() - t;
    Sleep(t < STEP ? (DWORD)((STEP - t) * 1000 + 0.5) : 0);
  }
  if (held) {
    push(0);
    Sleep(20);
  }
  drop();
  timeEndPeriod(1);
  return 0;
}
