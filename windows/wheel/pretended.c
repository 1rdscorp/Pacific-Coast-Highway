/*
 * A steering wheel that is only pretended, for the test of wheel.c (tests/unit/wheelProgram.test.ts): it takes the place of DirectInput and has a rim with some weight, a motor and an axis.
 * PRETENDED_WHEEL says what it is like: "way=-1" its motor works the other way round, "hidden=1" there is none, "stuck=1" it does not move, "lost=2" it is pulled out for a second after two,
 * "hands=1" somebody turns it to and fro, "refuse=1" another program holds it, "newer=1" it has the other number of an R5,
 * "only=1" (or 2, 3) it follows only if it is pushed in the first way of wheel.c (or the second, the third), and does nothing in the others, without a complaint. "press=4" hands push it to the right
 * with 4 N m from the second second on. "hold=0.7" hands hold it at this share of its way from then on, like a spring, and "back=4.5" they turn it back to the middle at this second. "free=1" there is no
 * steel at its end: it flies on, and the motor pulls it back with all that it has, while Windows says all the time that it is at its end. "end=0.98" its end of steel is a little before the place where
 * Windows would say that. "turns=5" its motor turns it no faster than that, turns per second. "rim=0.014" it weighs as little as that, kg m^2.
 * As some real ones it gives no force after a reset until it is told its gain. Every 20 ms it writes a line to the file PRETENDED_LOG: seconds, force of the motor, place, whether it is held.
 */
#define COBJMACROS
#define CINTERFACE
#define INITGUID
#define DIRECTINPUT_VERSION 0x0800
#include <windows.h>
#include <initguid.h>
#include <dinput.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static double at, speed, before, began, wrote;
static LONG force, range_low = 0, range_high = 65535;
static int held, playing, autocenter = 1, exclusive, gain = 10000, pushed_by;
static FILE *file;
static double setting(const char *name) {
  const char *all = getenv("PRETENDED_WHEEL"), *p = all ? strstr(all, name) : NULL;
  return p ? atof(p + strlen(name) + 1) : 0;
}
static double clock_(void) {
  LARGE_INTEGER f, c;
  QueryPerformanceFrequency(&f);
  QueryPerformanceCounter(&c);
  return (double)c.QuadPart / (double)f.QuadPart;
}
static int out_of_reach(void) {
  double lost = setting("lost"), t = clock_() - began;
  return lost && t > lost && t < lost + 1;
}
/* A rim of 0.03 kg m^2, if nothing else is said, on a motor of 5.5 N m that turns 900 degrees, with a little friction of its own. */
static void move(void) {
  double t = clock_(), way = setting("way") < 0 ? -1 : 1;
  double hold = setting("hold"), back = setting("back"), rim = setting("rim") ? setting("rim") : 0.03, end = setting("end") ? setting("end") : 1;
  static double target;
  if (!before) before = began = t;
  while (before < t) {
    double h = 0.0005, turns = setting("turns") * 6.2832, over = setting("free") ? fmax(0, fabs(at) - 1) * 7.854 * (at > 0 ? 1 : -1) : 0;
    double torque = playing && held && autocenter == 0 ? way * force / 10000.0 * gain / 10000.0 * (setting("only") && setting("only") != pushed_by ? 0 : 5.5) : 0, rub = 0.12 * tanh(speed / 0.05);
    if (turns && torque * speed > 0) torque *= fmax(0, fmin(1, 10 * (1 - fabs(speed) / turns)));
    if (over) torque = fmax(-5.5, fmin(5.5, torque - 60 * over - 7.5 * sqrt(rim) * speed));
    if (setting("press") && before - began > 2) torque += setting("press");
    if (hold) {
      double since = before - began, goal = since < 2 || (back && since > back) ? 0 : hold, way = fmax(-0.8 * h, fmin(0.8 * h, goal - target));
      target += way;
      torque += 20 * 7.854 * (target - at) + 1.2 * (7.854 * way / h - speed);
    }
    if (setting("hands")) torque += 1.5 * sin((before - began) * 9);
    speed += (torque - rub) / (hold ? rim + 0.05 : rim) * h; /* arms weigh something, too */
    if (setting("stuck")) speed = 0;
    at += speed / 7.854 * h; /* 450 degrees to each side */
    if (fabs(at) > end && !setting("free")) at = at > 0 ? end : -end, speed = 0;
    before += h;
  }
  if (t - wrote > 0.02) {
    wrote = t;
    if (!file && getenv("PRETENDED_LOG")) file = fopen(getenv("PRETENDED_LOG"), "w");
    if (file) fprintf(file, "%.3f %.4f %.5f %d\n", t - began, playing ? force / 10000.0 : 0, at, held), fflush(file);
  }
}

static ULONG STDMETHODCALLTYPE one(void *me) { (void)me; return 1; }

/* the effect */
static HRESULT STDMETHODCALLTYPE e_ask(IDirectInputEffect *e, REFIID i, void **p) { (void)e, (void)i; *p = NULL; return E_NOINTERFACE; }
static HRESULT STDMETHODCALLTYPE e_set(IDirectInputEffect *e, const DIEFFECT *d, DWORD flags) {
  (void)e;
  if (!held || out_of_reach()) return DIERR_INPUTLOST;
  if (!exclusive) return DIERR_NOTEXCLUSIVEACQUIRED;
  if (d->dwSize != sizeof *d || (flags & DIEP_TYPESPECIFICPARAMS && d->cbTypeSpecificParams != sizeof(DICONSTANTFORCE))) return DIERR_INVALIDPARAM;
  move();
  if (flags & DIEP_TYPESPECIFICPARAMS) force = ((DICONSTANTFORCE *)d->lpvTypeSpecificParams)->lMagnitude;
  if (abs((int)force) > 10000) return DIERR_INVALIDPARAM;
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE e_start(IDirectInputEffect *e, DWORD n, DWORD f) { (void)e, (void)n, (void)f; if (!held) return DIERR_NOTEXCLUSIVEACQUIRED; move(); playing = 1; return DI_OK; }
static HRESULT STDMETHODCALLTYPE e_stop(IDirectInputEffect *e) { (void)e; move(); playing = 0; return DI_OK; }
static HRESULT STDMETHODCALLTYPE e_status(IDirectInputEffect *e, DWORD *s) { (void)e; *s = playing ? DIEGES_PLAYING : 0; return DI_OK; }
static HRESULT STDMETHODCALLTYPE e_ok(IDirectInputEffect *e) { (void)e; return DI_OK; }
static IDirectInputEffectVtbl e_table = { .QueryInterface = e_ask, .AddRef = (void *)one, .Release = (void *)one, .SetParameters = e_set, .Start = e_start, .Stop = e_stop, .GetEffectStatus = e_status,
  .Download = e_ok, .Unload = e_ok };
static IDirectInputEffect the_effect = { &e_table };

/* the wheel */
static HRESULT STDMETHODCALLTYPE d_ask(IDirectInputDevice8W *d, REFIID i, void **p) { (void)d, (void)i; *p = NULL; return E_NOINTERFACE; }
static HRESULT STDMETHODCALLTYPE d_objects(IDirectInputDevice8W *d, LPDIENUMDEVICEOBJECTSCALLBACKW tell, void *ref, DWORD flags) {
  DIDEVICEOBJECTINSTANCEW o = { .dwSize = sizeof o, .guidType = GUID_XAxis, .dwOfs = DIJOFS_X, .dwType = DIDFT_ABSAXIS | DIDFT_FFACTUATOR, .dwFlags = DIDOI_FFACTUATOR };
  DIDEVICEOBJECTINSTANCEW pedal = { .dwSize = sizeof o, .guidType = GUID_ZAxis, .dwOfs = DIJOFS_Z, .dwType = DIDFT_ABSAXIS };
  (void)d, (void)flags;
  if (tell(&pedal, ref) == DIENUM_CONTINUE) tell(&o, ref);
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE d_set(IDirectInputDevice8W *d, REFGUID which, const DIPROPHEADER *h) {
  (void)d;
  if (which == DIPROP_FFGAIN) return gain = ((DIPROPDWORD *)h)->dwData, DI_OK;
  if (held && which != DIPROP_AUTOCENTER) return DIERR_ACQUIRED;
  if (which == DIPROP_RANGE) range_low = ((DIPROPRANGE *)h)->lMin, range_high = ((DIPROPRANGE *)h)->lMax;
  if (which == DIPROP_AUTOCENTER) autocenter = ((DIPROPDWORD *)h)->dwData != DIPROPAUTOCENTER_OFF;
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE d_hold(IDirectInputDevice8W *d) { (void)d; if (out_of_reach()) return DIERR_UNPLUGGED; if (setting("refuse")) return DIERR_OTHERAPPHASPRIO; held = 1; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_leave(IDirectInputDevice8W *d) { (void)d; move(); wrote = 0; held = playing = 0; move(); return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_state(IDirectInputDevice8W *d, DWORD size, void *p) {
  DIJOYSTATE2 *s = p;
  (void)d;
  if (out_of_reach()) held = playing = 0;
  if (!held) return DIERR_NOTACQUIRED;
  if (size != sizeof *s) return DIERR_INVALIDPARAM;
  move();
  memset(s, 0, size);
  s->lX = (LONG)lround(range_low + (fmax(-1, fmin(1, at)) + 1) / 2 * (range_high - range_low));
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE d_format(IDirectInputDevice8W *d, const DIDATAFORMAT *f) { (void)d; return f->dwDataSize == sizeof(DIJOYSTATE2) ? DI_OK : DIERR_INVALIDPARAM; }
static HRESULT STDMETHODCALLTYPE d_level(IDirectInputDevice8W *d, HWND w, DWORD flags) { (void)d; if (!IsWindow(w)) return E_HANDLE; exclusive = flags & DISCL_EXCLUSIVE; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_effect(IDirectInputDevice8W *d, REFGUID kind, const DIEFFECT *e, IDirectInputEffect **p, IUnknown *u) {
  (void)d, (void)u;
  if (!IsEqualGUID(kind, &GUID_ConstantForce) || e->rgdwAxes[0] != DIJOFS_X || !exclusive) return DIERR_INVALIDPARAM;
  pushed_by = e->cAxes == 2 ? 3 : e->rglDirection[0] ? 2 : 1;
  *p = &the_effect;
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE d_command(IDirectInputDevice8W *d, DWORD what) { (void)d; if (what == DISFFC_RESET) move(), playing = 0, force = 0, gain = 0; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_ffstate(IDirectInputDevice8W *d, DWORD *s) { (void)d; *s = DIGFFS_ACTUATORSON | DIGFFS_POWERON; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_caps(IDirectInputDevice8W *d, DIDEVCAPS *c) { (void)d; c->dwFlags = DIDC_ATTACHED | DIDC_FORCEFEEDBACK; c->dwAxes = 8; c->dwButtons = 32; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_get(IDirectInputDevice8W *d, REFGUID which, DIPROPHEADER *h) { (void)d; if (which == DIPROP_FFGAIN) ((DIPROPDWORD *)h)->dwData = gain; return DI_OK; }
static HRESULT STDMETHODCALLTYPE d_kinds(IDirectInputDevice8W *d, LPDIENUMEFFECTSCALLBACKW tell, void *ref, DWORD type) {
  DIEFFECTINFOW e = { .dwSize = sizeof e, .guid = GUID_ConstantForce, .tszName = L"Constant" };
  (void)d, (void)type;
  tell(&e, ref);
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE d_poll(IDirectInputDevice8W *d) { (void)d; return DI_OK; }
static IDirectInputDevice8WVtbl d_table = { .QueryInterface = d_ask, .AddRef = (void *)one, .Release = (void *)one, .EnumObjects = d_objects, .SetProperty = d_set, .Acquire = d_hold, .Unacquire = d_leave,
  .GetDeviceState = d_state, .SetDataFormat = d_format, .SetCooperativeLevel = d_level, .CreateEffect = d_effect, .SendForceFeedbackCommand = d_command, .GetForceFeedbackState = d_ffstate, .GetCapabilities = d_caps, .GetProperty = d_get, .EnumEffects = d_kinds, .Poll = d_poll };
static IDirectInputDevice8W the_wheel = { &d_table };

/* and what finds it */
static HRESULT STDMETHODCALLTYPE i_ask(IDirectInput8W *i, REFIID r, void **p) { (void)i, (void)r; *p = NULL; return E_NOINTERFACE; }
static HRESULT STDMETHODCALLTYPE i_list(IDirectInput8W *i, DWORD type, LPDIENUMDEVICESCALLBACKW tell, void *ref, DWORD flags) {
  DIDEVICEINSTANCEW w = { .dwSize = sizeof w, .guidInstance = GUID_XAxis, .guidProduct = { setting("newer") ? 0x0014346e : 0x0004346e, 0, 0, { 0, 0, 'P', 'I', 'D', 'V', 'I', 'D' } }, .tszProductName = L"Pretended R5" };
  (void)i, (void)type;
  move();
  if (!(flags & DIEDFL_FORCEFEEDBACK)) { /* a gamepad without a motor */
    DIDEVICEINSTANCEW pad = { .dwSize = sizeof pad, .guidInstance = GUID_YAxis, .guidProduct = { 0x028e045e, 0, 0, { 0 } }, .tszProductName = L"Pretended Pad" };
    tell(&pad, ref);
  }
  if (!setting("hidden") && !out_of_reach()) tell(&w, ref);
  return DI_OK;
}
static HRESULT STDMETHODCALLTYPE i_make(IDirectInput8W *i, REFGUID g, IDirectInputDevice8W **p, IUnknown *u) { (void)i, (void)g, (void)u; *p = &the_wheel; return DI_OK; }
static IDirectInput8WVtbl i_table = { .QueryInterface = i_ask, .AddRef = (void *)one, .Release = (void *)one, .EnumDevices = i_list, .CreateDevice = i_make };
static IDirectInput8W the_input = { &i_table };

__declspec(dllexport) HRESULT WINAPI DirectInput8Create(HINSTANCE h, DWORD version, REFIID which, void **p, IUnknown *u) {
  (void)h, (void)u;
  if (version != 0x0800 || !IsEqualGUID(which, &IID_IDirectInput8W)) return DIERR_INVALIDPARAM;
  *p = &the_input;
  return DI_OK;
}
