/*
 * wheel.c itself in a time of its own, hours in seconds, for the test of how it finds out which way the motor works (tests/unit/wheelProgram.test.ts). Around it there are a rim with some weight on a motor,
 * hands that hold it like a spring, and a vehicle that pulls the wheel back to the middle. What they are like is drawn by lot for every run, within what there is: motors of 2 to 12 N m, stiff and easy ones,
 * slow wires, ends of steel and ends that the motor makes, loose hands and clenched ones, hands that tremble.
 *
 * hours <what> <runs> <seed> writes one line of numbers, each after its name. <what> is
 *   hairpin     the motor is right. Held in a hairpin, and turned back at any moment
 *   trail       it is right. Ten minutes over rocks, turned to and fro and never let go
 *   loose       it is wrong, and nobody holds the wheel
 *   held        it is wrong, and somebody holds the wheel in a hairpin
 *   fight       it is wrong. Ten minutes, and never let go
 *   later       it is right, and after a minute somebody reverses it in the program of its maker and lets go
 */
#define WinMain the_program
#include "wheel.c"
#undef WinMain

#define HALF 7.854 /* from the middle to one side, radians: 450 degrees */
#define DEGREES (3.14159265 / 180)
#define PAST 64 /* steps that are remembered */
#define RIM 0.03 /* kg m^2 */

static unsigned long long seed;
static double lot(double low, double high) {
  seed ^= seed << 13, seed ^= seed >> 7, seed ^= seed << 17;
  return low + (high - low) * ((double)(seed >> 11) / 9007199254740992.0);
}
static double side(void) { return lot(0, 1) < 0.5 ? -1 : 1; }

/* What it is like: 1 or -1, N m, N m; how late the force comes and the place is known, seconds; the end of its way, N m per radian or 0 for steel; hands, N m per radian and per radian a second, kg m^2, radians;
   the vehicle: N m back to the middle, N m of a kick, and the end of its own steering wheel as a share. */
static struct { double motor, most, rubs, late, known, end, grip, calms, arms, trembles, pull, kicks, stop; } like;
/* What it does. `at` is a share of its way, `target` in radians, as is everything of the hands. */
static struct { double t, at, speed, lag, kick, kicked, target, pace, sent[PAST], was[PAST]; int n, holds; } now;

static void begin(double motor, double rocks) {
  static const double motors[] = { 2.2, 5.5, 5.5, 5.5, 12 }, grips[] = { 3, 8, 20, 50 };
  memset(&now, 0, sizeof now), memset(&like, 0, sizeof like);
  like.motor = motor, like.most = motors[(int)lot(0, 5)], like.rubs = lot(0.05, 0.3), like.late = lot(0.004, 0.03), like.known = lot(0, 0.016), like.end = lot(0, 1) < 0.5 ? 0 : 60;
  like.grip = grips[(int)lot(0, 4)], like.arms = lot(0.03, 0.09), like.calms = 2 * lot(0.3, 0.9) * sqrt(like.grip * (RIM + like.arms)), like.trembles = lot(0.001, 0.01);
  like.pull = lot(0.8, 4), like.kicks = rocks * lot(0.5, 4), like.stop = lot(0, 1) < 0.5 ? 0.98 : lot(0.6, 0.9);
  now.holds = 1;
  forget();
  memset(&astray, 0, sizeof astray), astray.rests = 1;
  other_way = 1;
}

/* The hands go on to this angle with so many radians per second. */
static void turn(double goal, double pace) {
  double way = within(goal - now.target, -pace * STEP, pace * STEP);
  now.target += way, now.pace = way / STEP;
}

/* N m of the vehicle, to the right. */
static double vehicle(void) { return -like.pull * (tanh(now.at * HALF / 0.785) + 0.05 * now.at * HALF); }

/* One STEP. Gives back what the motor is told, as a share to the right as the game sees it. */
static double go(void) {
  int late = (int)lround(like.late / STEP), known = (int)lround(like.known / STEP), k;
  double at, torque, end = like.end ? 1.1 : 1;
  now.t += STEP;
  if (now.n % 4 == 0) { /* the game says something 60 times a second */
    char line[120];
    if (now.t > now.kicked) now.kick *= 0.5;
    if (now.t > now.kicked && lot(0, 1) < 0.03) now.kick = lot(-1, 1) * like.kicks, now.kicked = now.t + lot(0.03, 0.2);
    torque = within((vehicle() + now.kick) / 5.5, -1, 1);
    snprintf(line, sizeof line, "force 1 17 0.055 0.13 0 0 %.3f 1 0.015 %.4f %.4f", like.stop, torque, torque);
    obey(line);
    learn(now.t);
  }
  at = now.n > known ? now.was[(now.n - known) % PAST] : 0;
  now.sent[now.n % PAST] = step(now.t, STEP, floor(within(at, -1, 1) * 32767) / 32768, 0);
  for (k = 0; k < 16; k++) {
    double h = STEP / 16;
    now.lag += ((now.n > late ? now.sent[(now.n - late) % PAST] : 0) - now.lag) * h / 0.004;
    torque = now.lag * like.motor * like.most;
    if (fabs(now.at) > 1 && like.end) { /* the motor makes that end, too, and has no more than all its force */
      double over = (fabs(now.at) - 1) * HALF * (now.at > 0 ? 1 : -1);
      torque = within(torque - over * like.end - sqrt(like.end * RIM) * now.speed, -like.most, like.most);
    }
    torque -= like.rubs * tanh(now.speed / 0.05);
    if (now.holds) torque += within(like.grip * (now.target + like.trembles * sin(now.t * 56) - now.at * HALF) + like.calms * (now.pace - now.speed), -14, 14);
    now.speed += torque / (RIM + (now.holds ? like.arms : 0)) * h;
    now.at += now.speed / HALF * h;
    if (fabs(now.at) > end) now.at = now.at > 0 ? end : -end, now.speed = 0;
  }
  now.was[++now.n % PAST] = now.at;
  return now_.force * other_way;
}

/* To and fro, as on a trail. */
static void drive(void) {
  static double goal, pace, until;
  if (now.t <= STEP) until = 1, goal = 0;
  if (now.t > until) goal = lot(-450, 450) * DEGREES, pace = lot(60, 500) * DEGREES, until = now.t + lot(0.4, 4);
  turn(goal, pace);
}

int main(int many, char **words) {
  const char *what = many > 1 ? words[1] : "";
  int runs = many > 2 ? atoi(words[2]) : 1, k, pushed = 0, turned = 0, found = 0, ran = 0, eased = 0;
  double sum = 0, most = 0, outward = 0;
  HANDLE answers = GetStdHandle(STD_OUTPUT_HANDLE);
  seed = many > 3 ? strtoull(words[3], NULL, 10) : 1;
  out = CreateFileA("NUL", GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL); /* what wheel.c has to say */
  lock = CreateMutexW(NULL, FALSE, NULL);
  for (k = 0; k < runs; k++) {
    int wrong = !strcmp(what, "loose") || !strcmp(what, "held") || !strcmp(what, "fight"), before = WATCHING;
    double until = 0, from = 0, when = 0, wide = 0, hairpin = side() * lot(260, 445) * DEGREES, back = lot(0, 2.5), away = lot(0, 1) < 0.3 ? lot(-400, 400) * DEGREES : 0, pace = lot(100, 700) * DEGREES;
    begin(wrong ? -1 : 1, !strcmp(what, "trail") || (!strcmp(what, "fight") && k % 2));
    if (wrong && like.grip < 8) like.grip = 8;
    if (!strcmp(what, "hairpin")) until = 12;
    else if (!strcmp(what, "trail") || !strcmp(what, "fight")) until = 600;
    else if (!strcmp(what, "later")) until = 100;
    else until = 40;
    if (!strcmp(what, "held")) from = 2 + fabs(hairpin) / 5;
    while (now.t < until && !(wrong && when)) {
      double told, place;
      if (!strcmp(what, "hairpin")) turn(now.t < 2 ? 0 : now.t < 2 + fabs(hairpin) / 7 + back ? hairpin : away, now.t < 2 + fabs(hairpin) / 7 ? 7 : pace);
      else if (!strcmp(what, "held")) turn(now.t < 2 ? 0 : hairpin, 5);
      else if (!strcmp(what, "loose")) turn(hairpin / 10, 3), now.holds = now.t < 2;
      else if (!strcmp(what, "later") && now.t > 59) turn(0.4, 9), like.motor = now.t < 60 ? 1 : -1, now.holds = now.t < 60.5;
      else drive();
      place = now.at;
      told = go();
      if ((wrong || (!strcmp(what, "later") && now.t > 60)) && !from && fabs(now.at) > ASTRAY_AT) from = now.t;
      if (!when && other_way < 0) when = now.t;
      /* outward, though the vehicle pulls it in, and not at the end of its way, where it can go no further; kicks go both ways */
      if (!like.kicks && told * place > 0 && fabs(told) > 0.05 && fabs(vehicle()) > 0.5 && fabs(place) < ASTRAY_END && fabs(now.speed) < 1) wide += STEP;
      if (astray.stage == EASED && before != EASED) eased++;
      before = astray.stage;
    }
    pushed += wide > 0, outward += wide, turned += when > 0;
    if (!from) continue;
    ran++;
    if (when) found++, sum += when - from, most = fmax(most, when - from);
  }
  out = answers;
  {
    char line[300];
    snprintf(line, sizeof line, "turned %d pushed %d seconds %.3f eased %.2f ran %d found %d after %.2f most %.2f", turned, pushed, outward, (double)eased / runs, ran, found, found ? sum / found : 0, most);
    say(line);
  }
  return 0;
}
