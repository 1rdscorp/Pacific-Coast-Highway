/*
 * wheel-test.exe: finds out by itself in which ways a steering wheel can be moved on this computer, and in which it stays still although Windows says that all is well. For players whose wheel does not
 * push back: they start it with their hands off the wheel, and send what it has found. It tries one way after the other, each with a gentle push of at most a third of the motor for about a second,
 * and looks whether the wheel turns. The last ways come after Windows.Gaming.Input has been started, which the browser part of the game uses to read the wheel.
 */
#define COBJMACROS
#define CINTERFACE
#define INITGUID
#define DIRECTINPUT_VERSION 0x0800
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <initguid.h>
#include <dinput.h>
#include <math.h>
#include <mmsystem.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <tlhelp32.h>

#define FORCE 3300
#define MOVED 1.5 /* degrees of a wheel that turns 900 */

static char all[60000];
static void tell(const char *how, ...) {
  char line[600];
  va_list a;
  va_start(a, how);
  vsnprintf(line, sizeof line, how, a);
  va_end(a);
  printf("%s\n", line), fflush(stdout);
  strncat(all, line, sizeof all - strlen(all) - 3), strcat(all, "\r\n");
}
static double seconds(void) {
  LARGE_INTEGER f, c;
  QueryPerformanceFrequency(&f), QueryPerformanceCounter(&c);
  return (double)c.QuadPart / (double)f.QuadPart;
}
static void rest(double s) {
  double until = seconds() + s;
  MSG m;
  while (seconds() < until) {
    while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
    Sleep(2);
  }
}

static IDirectInput8W *input;
static IDirectInputDevice8W *wheel;
static IDirectInputEffect *effect;
static HWND window;
static GUID found;
static int have, motors;
static DWORD ofs[8], ids[8];
static char kinds[300];

static BOOL CALLBACK pick(const DIDEVICEINSTANCEW *d, void *none) {
  char name[200] = "";
  (void)none;
  WideCharToMultiByte(CP_UTF8, 0, d->tszProductName, -1, name, sizeof name, NULL, NULL);
  tell("with a motor: %s %04x:%04x, type %lx, driver %08lx", name, LOWORD(d->guidProduct.Data1), HIWORD(d->guidProduct.Data1), (unsigned long)d->dwDevType, (unsigned long)d->guidFFDriver.Data1);
  if (!have++ || LOWORD(d->guidProduct.Data1) == 0x346e) found = d->guidInstance;
  return DIENUM_CONTINUE;
}
static BOOL CALLBACK axis(const DIDEVICEOBJECTINSTANCEW *o, void *none) {
  char name[100] = "";
  (void)none;
  if (!(o->dwFlags & DIDOI_FFACTUATOR) || motors > 7) return DIENUM_CONTINUE;
  WideCharToMultiByte(CP_UTF8, 0, o->tszName, -1, name, sizeof name, NULL, NULL);
  tell("  axis with a motor: %s, offset %lu, id %lx, most %lu", name, (unsigned long)o->dwOfs, (unsigned long)o->dwType, (unsigned long)o->dwFFMaxForce);
  ofs[motors] = o->dwOfs, ids[motors++] = o->dwType;
  return DIENUM_CONTINUE;
}
static BOOL CALLBACK kind(const DIEFFECTINFOW *e, void *none) {
  char name[60] = "";
  (void)none;
  WideCharToMultiByte(CP_UTF8, 0, e->tszName, -1, name, sizeof name, NULL, NULL);
  if (strlen(kinds) + strlen(name) < sizeof kinds - 3) strcat(kinds, name), strcat(kinds, ", ");
  return DIENUM_CONTINUE;
}
static HRESULT number(REFGUID which, DWORD value, int set, DWORD *out) {
  DIPROPDWORD p = { { sizeof p, sizeof p.diph, 0, DIPH_DEVICE }, value };
  HRESULT hr = set ? IDirectInputDevice8_SetProperty(wheel, which, &p.diph) : IDirectInputDevice8_GetProperty(wheel, which, &p.diph);
  if (out) *out = p.dwData;
  return hr;
}
static int at(double *degrees) {
  DIJOYSTATE2 s;
  IDirectInputDevice8_Poll(wheel);
  if (FAILED(IDirectInputDevice8_GetDeviceState(wheel, sizeof s, &s))) return 0;
  *degrees = s.lX / 32768. * 450;
  return 1;
}
static void drop(void) {
  if (effect) IDirectInputEffect_Stop(effect), IDirectInputEffect_Unload(effect), IDirectInputEffect_Release(effect);
  effect = NULL;
  if (wheel) IDirectInputDevice8_Unacquire(wheel), IDirectInputDevice8_Release(wheel);
  wheel = NULL;
}

/* One way to push. */
typedef struct {
  const char *name;
  int reset;    /* 0 no command at all, 1 reset and actuators on, 2 stop all and then reload the effect */
  int gain;     /* when its strength is set: 0 never, 1 before the reset, 2 after it, 3 both */
  int along;    /* -1: no direction, 1: with one; 2: two axes; 3: the second axis alone */
  int live;     /* 1: begins with nothing, and is changed while it plays. 0: begins with all of it. 2: starts anew with every change */
  int by_id, front, type; /* type 0: constant, 1: slow wave, 2: spring that pulls to one side */
} Way;
static const Way WAYS[] = {
  { "as the game does it", 1, 2, -1, 1, 0, 0, 0 },
  { "with a direction", 1, 3, 1, 1, 0, 0, 0 },
  { "strength only before the reset", 1, 1, 1, 1, 0, 0, 0 },
  { "without any reset or strength", 0, 0, 1, 1, 0, 0, 0 },
  { "without a reset", 0, 1, 1, 1, 0, 0, 0 },
  { "force there from the beginning", 1, 3, 1, 0, 0, 0, 0 },
  { "no reset, force from the beginning", 0, 1, 1, 0, 0, 0, 0 },
  { "started anew every time", 1, 3, 1, 2, 0, 0, 0 },
  { "stopped and loaded again", 2, 3, 1, 1, 0, 0, 0 },
  { "both axes", 1, 3, 2, 1, 0, 0, 0 },
  { "the second axis alone", 1, 3, 3, 1, 0, 0, 0 },
  { "axis by its number", 1, 3, 1, 1, 1, 0, 0 },
  { "window in front", 1, 3, 1, 1, 0, 1, 0 },
  { "a wave", 1, 3, 1, 0, 0, 0, 1 },
  { "a spring", 1, 3, 1, 0, 0, 0, 2 },
};

static int attempt(const Way *w) {
  static DWORD axes[2];
  static LONG way[2];
  DICONSTANTFORCE constant = { w->live ? 0 : FORCE };
  DIPERIODIC wave = { FORCE, 0, 0, 700000 };
  DICONDITION spring[2] = { { 10000, 10000, 10000, FORCE, FORCE, 0 }, { 0, 0, 0, 0, 0, 0 } };
  DIEFFECT e = { .dwSize = sizeof e, .dwDuration = INFINITE, .dwGain = DI_FFNOMINALMAX, .dwTriggerButton = DIEB_NOTRIGGER, .cAxes = 1, .rgdwAxes = axes, .rglDirection = way };
  DIPROPRANGE range = { { sizeof range, sizeof range.diph, 0, DIPH_DEVICE }, -32768, 32767 };
  const char *step = "device";
  int side;
  double from = 0, now = 0, most = 0, begun;
  DWORD playing = 0, state = 0, gain = 0;
  HRESULT hr, worst = 0, hs = -1;
  int one = motors > 1 && w->along == 3 ? 1 : 0;
  drop();
  hr = IDirectInput8_CreateDevice(input, &found, &wheel, NULL);
  if (SUCCEEDED(hr)) step = "format", hr = IDirectInputDevice8_SetDataFormat(wheel, &c_dfDIJoystick2);
  if (SUCCEEDED(hr)) step = "level", hr = IDirectInputDevice8_SetCooperativeLevel(wheel, window, DISCL_EXCLUSIVE | (w->front ? DISCL_FOREGROUND : DISCL_BACKGROUND));
  if (SUCCEEDED(hr)) {
    IDirectInputDevice8_SetProperty(wheel, DIPROP_RANGE, &range.diph);
    number(DIPROP_AUTOCENTER, DIPROPAUTOCENTER_OFF, 1, NULL);
    if (w->gain & 1) number(DIPROP_FFGAIN, 10000, 1, NULL);
    if (w->front) ShowWindow(window, SW_SHOW), SetForegroundWindow(window), rest(0.2);
    step = "hold", hr = IDirectInputDevice8_Acquire(wheel);
  }
  if (FAILED(hr)) return tell("%-36s fails at \"%s\": %08lx", w->name, step, (unsigned long)hr), drop(), 0;
  if (w->reset == 1) {
    HRESULT a = IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_RESET), b = IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_SETACTUATORSON);
    if (FAILED(a) || FAILED(b)) tell("  reset %08lx, actuators on %08lx", (unsigned long)a, (unsigned long)b);
  }
  if (w->gain & 2) number(DIPROP_FFGAIN, 10000, 1, NULL);
  axes[0] = w->by_id ? ids[one] : ofs[one], axes[1] = w->by_id ? ids[1] : ofs[1];
  way[0] = w->along == -1 ? 0 : 1, way[1] = 0;
  e.dwFlags = DIEFF_CARTESIAN | (w->by_id ? DIEFF_OBJECTIDS : DIEFF_OBJECTOFFSETS);
  if (w->along == 2) {
    if (motors < 2) return tell("%-36s there is only one", w->name), drop(), 0;
    e.cAxes = 2;
  }
  if (w->along == 3 && motors < 2) return tell("%-36s there is none", w->name), drop(), 0;
  e.cbTypeSpecificParams = w->type == 1 ? sizeof wave : w->type == 2 ? sizeof spring[0] : sizeof constant;
  e.lpvTypeSpecificParams = w->type == 1 ? (void *)&wave : w->type == 2 ? (void *)spring : (void *)&constant;
  { /* it has to lie still, and is pushed to the middle */
    double t = seconds(), quiet = t;
    at(&from);
    while (seconds() - quiet < 0.3 && seconds() - t < 5) {
      rest(0.02), at(&now);
      if (fabs(now - from) > 0.4) quiet = seconds(), from = now;
    }
    from = now;
    if (seconds() - t >= 5) tell("  (it does not lie still)");
  }
  side = from > 0 ? -1 : 1;
  constant.lMagnitude *= side, spring[0].lOffset = 9000 * side;
  hr = IDirectInputDevice8_CreateEffect(wheel, w->type == 1 ? &GUID_Sine : w->type == 2 ? &GUID_Spring : &GUID_ConstantForce, &e, &effect, NULL);
  if (FAILED(hr)) return tell("%-36s cannot be made: %08lx", w->name, (unsigned long)hr), drop(), 0;
  hr = IDirectInputEffect_Start(effect, 1, 0);
  if (w->reset == 2) {
    IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_STOPALL);
    IDirectInputEffect_Unload(effect), IDirectInputEffect_Download(effect);
    IDirectInputDevice8_SendForceFeedbackCommand(wheel, DISFFC_SETACTUATORSON);
    hr = IDirectInputEffect_Start(effect, 1, 0);
  }
  if (FAILED(hr)) return tell("%-36s does not start: %08lx", w->name, (unsigned long)hr), drop(), 0;
  begun = seconds();
  while (seconds() - begun < 1.3) {
    double t = seconds() - begun;
    if (w->live) {
      DIEFFECT c = { .dwSize = sizeof c, .dwFlags = e.dwFlags, .cbTypeSpecificParams = sizeof constant, .lpvTypeSpecificParams = &constant };
      constant.lMagnitude = (LONG)(side * FORCE * fmin(1, t / 0.4));
      hr = IDirectInputEffect_SetParameters(effect, &c, DIEP_TYPESPECIFICPARAMS | (w->live == 2 ? DIEP_START : 0));
      if (FAILED(hr)) worst = hr;
    }
    if (at(&now)) most = fmax(most, fabs(now - from));
    if (most > 30) break;
    rest(0.008);
  }
  IDirectInputEffect_GetEffectStatus(effect, &playing);
  hs = IDirectInputDevice8_GetForceFeedbackState(wheel, &state);
  number(DIPROP_FFGAIN, 0, 0, &gain);
  tell("%-36s %s  %.1f degrees (from %.0f), plays %lu, worst answer %08lx, state %lx (%08lx), strength %lu", w->name, most > MOVED ? "MOVES " : "still ", most, from, (unsigned long)playing,
    (unsigned long)worst, (unsigned long)state, (unsigned long)hs, (unsigned long)gain);
  drop();
  if (w->front) ShowWindow(window, SW_HIDE);
  rest(0.5);
  return most > MOVED;
}

/* Starts Windows.Gaming.Input, as the browser part of the game does, and asks it for all wheels and controllers. */
static void other_way_in(void) {
  static const GUID RAW = { 0xeb8d0792, 0xe95a, 0x4b19, { 0xaf, 0xc7, 0x0a, 0x59, 0xf8, 0xbf, 0x75, 0x9e } }, RACING = { 0x3ac12cd5, 0x581b, 0x4936, { 0x9f, 0x94, 0x69, 0xf1, 0xe6, 0x51, 0x4c, 0x7d } };
  HMODULE m = LoadLibraryExW(L"combase.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
  HRESULT (WINAPI *begin)(int) = (void *)GetProcAddress(m, "RoInitialize");
  HRESULT (WINAPI *text)(const WCHAR *, UINT32, void **) = (void *)GetProcAddress(m, "WindowsCreateString");
  HRESULT (WINAPI *factory)(void *, const GUID *, void **) = (void *)GetProcAddress(m, "RoGetActivationFactory");
  const WCHAR *names[] = { L"Windows.Gaming.Input.RawGameController", L"Windows.Gaming.Input.RacingWheel" };
  const GUID *which[] = { &RAW, &RACING };
  int k;
  if (!m || !begin || !text || !factory) { tell("no Windows.Gaming.Input here"); return; }
  begin(1);
  for (k = 0; k < 2; k++) {
    void *s = NULL, *list = NULL;
    void ***f = NULL;
    UINT32 n = 0;
    HRESULT hr = text(names[k], (UINT32)wcslen(names[k]), &s);
    if (SUCCEEDED(hr)) hr = factory(s, which[k], (void **)&f);
    if (SUCCEEDED(hr)) {
      hr = ((HRESULT (STDMETHODCALLTYPE *)(void *, void **))(*f)[10])(f, &list); /* after IUnknown, IInspectable and four about events: the list */
      rest(1.5); /* it finds them only after a while */
      hr = ((HRESULT (STDMETHODCALLTYPE *)(void *, void **))(*f)[10])(f, &list);
      if (SUCCEEDED(hr) && list) ((HRESULT (STDMETHODCALLTYPE *)(void *, UINT32 *))(*(void ***)list)[7])(list, &n);
    }
    tell("%ls: %08lx, sees %u", names[k], (unsigned long)hr, n);
  }
}

static void programs(void) {
  static const char *known[] = { "moza", "pit house", "pithouse", "simhub", "pacific coast", "wheel-feedback", "gameinput", "vjoy", "lghub", "steam.exe", "crewchief", "joystick", "x360ce", "trueforce", "irffb", "fanalab" };
  PROCESSENTRY32 p = { .dwSize = sizeof p };
  HANDLE h = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  char seen[600] = "";
  for (BOOL more = Process32First(h, &p); more; more = Process32Next(h, &p)) {
    char low[MAX_PATH];
    strcpy(low, p.szExeFile), CharLowerA(low);
    for (unsigned k = 0; k < sizeof known / sizeof *known; k++) if (strstr(low, known[k]) && !strstr(seen, p.szExeFile) && strlen(seen) + strlen(p.szExeFile) < sizeof seen - 3) strcat(seen, p.szExeFile), strcat(seen, ", ");
  }
  CloseHandle(h);
  tell("programs that have to do with wheels: %s", *seen ? seen : "none");
}

static void copy(void) {
  HGLOBAL g = GlobalAlloc(GMEM_MOVEABLE, strlen(all) + 1);
  FILE *f = fopen("wheel-test.txt", "wb");
  if (f) fputs(all, f), fclose(f);
  strcpy(GlobalLock(g), all), GlobalUnlock(g);
  if (OpenClipboard(window)) EmptyClipboard(), SetClipboardData(CF_TEXT, g), CloseClipboard();
}

int main(int n, char **a) {
  HMODULE library = n > 1 && !strncmp(a[1], "--test=", 7) ? LoadLibraryA(a[1] + 7) : LoadLibraryExW(L"dinput8.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
  HRESULT (WINAPI *create)(HINSTANCE, DWORD, REFIID, void **, IUnknown *) = (void *)GetProcAddress(library, "DirectInput8Create");
  WNDCLASSW c = { .lpfnWndProc = DefWindowProcW, .hInstance = GetModuleHandleW(NULL), .lpszClassName = L"pch wheel test" };
  int moved = 0, k, quick = n > 1;
  DIDEVCAPS caps = { .dwSize = sizeof caps };
  timeBeginPeriod(1);
  printf("\nPacific Coast Highway: wheel test\n\nClose the game and all other racing games. MOZA Pit House may stay open.\nTAKE YOUR HANDS OFF THE WHEEL, and leave it alone for about a minute.\n");
  printf("It will try to turn the wheel gently, again and again.\n\nPress Enter to begin.\n");
  if (!quick) getchar();
  tell("wheel test 1");
  programs();
  RegisterClassW(&c);
  window = CreateWindowExW(0, c.lpszClassName, L"Wheel test", WS_OVERLAPPEDWINDOW, 100, 100, 300, 120, NULL, NULL, c.hInstance, NULL);
  if (!create || FAILED(create(c.hInstance, DIRECTINPUT_VERSION, &IID_IDirectInput8W, (void **)&input, NULL))) return tell("no DirectInput"), copy(), 1;
  IDirectInput8_EnumDevices(input, DI8DEVCLASS_GAMECTRL, pick, NULL, DIEDFL_ATTACHEDONLY | DIEDFL_FORCEFEEDBACK);
  if (!have) tell("Windows sees no wheel with a motor.");
  else {
    if (SUCCEEDED(IDirectInput8_CreateDevice(input, &found, &wheel, NULL))) {
      IDirectInputDevice8_SetDataFormat(wheel, &c_dfDIJoystick2);
      if (SUCCEEDED(IDirectInputDevice8_GetCapabilities(wheel, &caps)))
        tell("  flags %lx, axes %lu, buttons %lu, period %lu, step %lu, firmware %lx", (unsigned long)caps.dwFlags, (unsigned long)caps.dwAxes, (unsigned long)caps.dwButtons, (unsigned long)caps.dwFFSamplePeriod,
          (unsigned long)caps.dwFFMinTimeResolution, (unsigned long)caps.dwFirmwareRevision);
      IDirectInputDevice8_EnumObjects(wheel, axis, NULL, DIDFT_AXIS);
      IDirectInputDevice8_EnumEffects(wheel, kind, NULL, DIEFT_ALL);
      tell("  can do: %s", kinds);
      drop();
    }
    if (!motors) ofs[0] = DIJOFS_X, motors = 1, tell("  no axis says that it has a motor");
    for (k = 0; k < (int)(sizeof WAYS / sizeof *WAYS); k++) moved += attempt(&WAYS[k]);
    tell("now with the browser's way to the wheel open as well");
    other_way_in();
    for (k = 0; k < 4; k++) moved += attempt(&WAYS[k == 3 ? 5 : k]);
    tell(moved ? "%d ways have moved the wheel" : "Nothing has moved the wheel.", moved);
  }
  copy();
  printf("\nDone. The result has been copied: go to the chat with Claude, press Ctrl+V, and send it.\nIt is also in the file wheel-test.txt beside this program.\n\nPress Enter to close.\n");
  if (!quick) getchar();
  return 0;
}
