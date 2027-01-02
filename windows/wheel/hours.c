/*
 * wheel.c itself in a time of its own, hours in seconds, for the test of how it finds out which way the motor works (tests/unit/wheelProgram.test.ts). Around it there are a rim with some weight on a motor,
 * hands that hold it like a spring, and a vehicle that pulls the wheel back to the middle, on asphalt or on gravel that shakes it. What they are like is drawn by lot for every run, within what there is:
 * motors of 2 to 12 N m, quick and slow ones, light rims and heavy ones, slow wires, ends of steel and ends that the motor makes, soft or hard, calm or springy, with steel behind them or nothing, loose
 * hands and clenched ones, hands that tremble, and hands that correct something all the time.
 *
 * hours <what> <runs> <seed> writes one line of numbers, each after its name. <what> is
 *   hairpins    the motor is right. Half a minute in one hairpin after the other, some up to the end of the wheel, and turned back at any moment
 *   trail       it is right. Ten minutes over rocks, turned to and fro and never let go
 *   whirled     it is right. Somebody whirls the wheel to its end, and lets go of it there
 *   loose       it is wrong, and nobody holds the wheel
 *   held        it is wrong, and somebody holds the wheel quite still in a hairpin
 *   fight       it is wrong. Ten minutes, and never let go
 *   later       it is right, and after a minute somebody reverses it in the program of its maker and lets go
 *   mistaken    it is right, and wheel.c has just turned it round all the same. Somebody holds the wheel in a hairpin, and after a second he has enough and lets go
 */
#define WinMain the_program
#include "wheel.c"
#undef WinMain

#define HALF 7.854 /* from the middle to one side, radians: 450 degrees */
#define DEGREES (3.14159265 / 180)
#define PAST 64 /* steps that are remembered */
#define WAVES 4

static unsigned long long seed;
static double lot(double low, double high) {
  seed ^= seed << 13, seed ^= seed >> 7, seed ^= seed << 17;
  return low + (high - low) * ((double)(seed >> 11) / 9007199254740992.0);
}
static double side(void) { return lot(0, 1) < 0.5 ? -1 : 1; }

/* What it is like: 1 or -1, N m, turns per second at the most or 0, N m, kg m^2; how late the force comes and the place is known, seconds; the end of its way, N m per radian or 0 for steel, how much it
   calms a wheel that runs into it, 1 is all of it, and the share of its way where there is steel in any case; hands, N m per radian and per radian a second, kg m^2, radians, and how they correct:
   radians and radians per second; the vehicle: N m back to the middle, N m of a kick, N m with which gravel shakes it and how quickly, radians per second, and the end of its own steering wheel as a share. */
static struct { double motor, most, fast, rubs, rim, late, known, end, soaks, steel, grip, calms, arms, trembles, sways[WAVES], pace[WAVES], pull, kicks, shakes, shaking, stop; } like;
/* What it does. `at` is a share of its way, `target` in radians, as is everything of the hands. */
static struct { double t, at, speed, lag, kick, kicked, target, pace, sent[PAST], was[PAST]; int n, holds; } now;

static void draw(double motor, double rocks, double sways) {
  static const double motors[] = { 2.2, 5.5, 5.5, 5.5, 12 }, grips[] = { 3, 8, 20, 50 };
  double sum = 0;
  int k, end;
  memset(&now, 0, sizeof now), memset(&like, 0, sizeof like);
  like.motor = motor, like.most = motors[(int)lot(0, 5)], like.fast = lot(0, 1) < 0.3 ? 0 : lot(3, 8), like.rubs = lot(0.05, 0.3);
  like.rim = 0.012 * pow(3.4, lot(0, 1)), like.late = lot(0.004, 0.03), like.known = lot(0, 0.016);
  end = like.most < 5 ? 0 : (int)lot(0, 4); /* small ones have an end of steel, and Windows says 1 a little before it */
  like.end = end == 0 ? 0 : end == 1 ? 60 : lot(15, 100), like.soaks = lot(0.2, 0.9), like.steel = end == 0 ? lot(1, 1.03) : end == 1 ? 1.1 : 99;
  like.grip = grips[(int)lot(0, 4)], like.arms = lot(0.03, 0.09), like.calms = 2 * lot(0.3, 0.9) * sqrt(like.grip * (like.rim + like.arms)), like.trembles = lot(0.001, 0.01);
  for (k = 0; k < WAVES; k++) like.pace[k] = 0.3 * pow(8.3, lot(0, 1)) * 6.2832, like.sways[k] = lot(0.5, 1), sum += like.sways[k] * like.sways[k] / 2;
  for (k = 0; k < WAVES; k++) like.sways[k] *= sways * DEGREES / sqrt(sum);
  like.pull = lot(0.8, 4), like.kicks = rocks * lot(0.5, 4), like.shakes = lot(0, 1) < 0.5 ? 0 : lot(0, 2.4), like.shaking = lot(90, 190), like.stop = lot(0, 1) < 0.5 ? 0.98 : lot(0.6, 0.9);
  now.holds = 1;
  begin(0);
}

/* The hands go on to this angle with so many radians per second. */
static void turn(double goal, double pace) {
  double way = within(goal - now.target, -pace * STEP, pace * STEP);
  now.target += way, now.pace = way / STEP;
}

/* What they correct all the while, radians. */
static double corrected(double t) {
  double by = 0;
  int k;
  for (k = 0; k < WAVES; k++) by += like.sways[k] * sin(t * like.pace[k] + k);
  return by;
}

/* N m of the vehicle, to the right. */
static double vehicle(void) { return -like.pull * (tanh(now.at * HALF / 0.785) + 0.05 * now.at * HALF); }

/* One STEP. Gives back what the motor is told, as a share to the right as the game sees it. */
static double go(void) {
  int late = (int)lround(like.late / STEP), known = (int)lround(like.known / STEP), k;
  double at, torque, hands, pace;
  now.t += STEP;
  if (now.n % 4 == 0) { /* the game says something 60 times a second */
    char line[120];
    if (now.t > now.kicked) now.kick *= 0.5;
    if (now.t > now.kicked && lot(0, 1) < 0.03) now.kick = lot(-1, 1) * like.kicks, now.kicked = now.t + lot(0.03, 0.2);
    torque = within((vehicle() + now.kick + like.shakes * sin(now.t * like.shaking)) / 5.5, -1, 1);
    snprintf(line, sizeof line, "force 1 17 0.055 0.13 0 0 %.3f 1 0.015 %.4f %.4f", like.stop, torque, torque);
    obey(line);
    learn(now.t);
  }
  at = now.n > known ? now.was[(now.n - known) % PAST] : 0;
  now.sent[now.n % PAST] = step(now.t, STEP, floor(within(at, -1, 1) * 32767) / 32768, 0);
  hands = now.target + corrected(now.t) + like.trembles * sin(now.t * 56);
  pace = now.pace + (corrected(now.t) - corrected(now.t - STEP)) / STEP;
  for (k = 0; k < 8; k++) {
    double h = STEP / 8;
    now.lag += ((now.n > late ? now.sent[(now.n - late) % PAST] : 0) - now.lag) * h / 0.004;
    torque = now.lag * like.motor * like.most;
    if (like.fast && torque * now.speed > 0) torque *= within(10 * (1 - fabs(now.speed) / (like.fast * 6.2832)), 0, 1);
    if (fabs(now.at) > 1 && like.end) { /* the motor makes that end, too, and has no more than all its force */
      double over = (fabs(now.at) - 1) * HALF * (now.at > 0 ? 1 : -1);
      torque = within(torque - over * like.end - 2 * like.soaks * sqrt(like.end * like.rim) * now.speed, -like.most, like.most);
    }
    torque -= like.rubs * tanh(now.speed / 0.05);
    if (now.holds) torque += within(like.grip * (hands - now.at * HALF) + like.calms * (pace - now.speed), -14, 14);
    now.speed += torque / (like.rim + (now.holds ? like.arms : 0)) * h;
    now.at += now.speed / HALF * h;
    if (fabs(now.at) > like.steel) now.at = now.at > 0 ? like.steel : -like.steel, now.speed = 0;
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

/* One hairpin after the other, left and right. */
static void wind(void) {
  static double goal, pace, until;
  if (now.t <= STEP) until = 2, goal = 0;
  if (now.t > until) {
    pace = lot(100, 700) * DEGREES;
    goal = goal ? 0 : side() * lot(260, 475) * DEGREES;
    until = now.t + fabs(goal) / pace + (goal ? lot(0, 5) : lot(0.3, 2));
  }
  turn(goal, pace);
}

static const char *what = "";
static int is(const char *name) { return !strcmp(what, name); }

int main(int many, char **words) {
  int runs = many > 2 ? atoi(words[2]) : 1, k, pushed = 0, turned = 0, found = 0, ran = 0, eased = 0, sides = 0, wrong;
  double sum = 0, most = 0, outward = 0, fastest = 0;
  HANDLE answers = GetStdHandle(STD_OUTPUT_HANDLE);
  seed = many > 3 ? strtoull(words[3], NULL, 10) : 1;
  if (many > 1) what = words[1];
  wrong = is("loose") || is("held") || is("fight");
  out = CreateFileA("NUL", GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL); /* what wheel.c has to say */
  lock = CreateMutexW(NULL, FALSE, NULL);
  for (k = 0; k < runs; k++) {
    int before = WATCHING, end = 0, way;
    double until = is("hairpins") ? 30 : is("trail") || is("fight") ? 600 : is("later") ? 100 : is("whirled") ? 8 : 40, from = 0, when = 0, wide = 0, hairpin = side() * lot(260, 445) * DEGREES, pace = lot(14, 20);
    draw(wrong ? -1 : 1, is("trail") || (is("fight") && k % 2), !is("held") && k % 3 ? lot(2, 6) : 0);
    if (wrong && like.grip < 8) like.grip = 8;
    if (is("held")) from = 2 + fabs(hairpin) / 5;
    while (now.t < until && !((wrong || is("mistaken")) && when)) {
      double told, place = now.at;
      if (is("hairpins")) wind();
      else if (is("held")) turn(now.t < 2 ? 0 : hairpin, 5);
      else if (is("whirled")) turn(now.t < 1 ? 0 : hairpin > 0 ? 9 : -9, pace), now.holds = now.holds && fabs(now.at) < 0.98;
      else if (is("loose")) turn(hairpin / 10, 3), now.holds = now.t < 2;
      else if (is("later") && now.t > 59) turn(0.4, 9), like.motor = now.t < 60 ? 1 : -1, now.holds = now.t < 60.5;
      else if (is("mistaken")) turn(hairpin, 5), now.holds = now.t < 5;
      else drive();
      if (is("mistaken") && !from && now.t > 4) from = now.t, other_way = -1, now_.awake = 0, astray.stage = WATCHING, astray.answers = 0, astray.unsure = 1;
      way = other_way;
      told = go();
      if ((wrong || (is("later") && now.t > 60)) && !from && fabs(now.at) > ASTRAY_AT) from = now.t;
      if (is("whirled") && !from && !now.holds && fabs(now.at) < 0.9) from = now.t, end = hairpin > 0 ? 1 : -1; /* it is on its way back */
      if (!when && other_way != way) when = now.t;
      if (from && !when) fastest = fmax(fastest, fabs(now.speed) / 6.2832);
      if (from && !when && fabs(now.at) > 0.9 && end * now.at <= 0) sides += end != 0, end = now.at > 0 ? 1 : -1;
      /* outward, though the vehicle pulls it in, and not at the end of its way, where it can go no further; kicks go both ways, and so does gravel */
      if (!like.kicks && !like.shakes && told * place > 0 && fabs(told) > 0.05 && fabs(vehicle()) > 0.5 && fabs(place) < ASTRAY_END && fabs(now.speed) < 1) wide += STEP;
      eased += astray.stage != before && (astray.stage == EASED || astray.stage == PUSHED);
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
    snprintf(line, sizeof line, "turned %d pushed %d seconds %.3f eased %.2f ran %d found %d after %.2f most %.2f fastest %.1f sides %d", turned, pushed, outward, (double)eased / runs, ran, found,
      found ? sum / found : 0, most, fastest, sides);
    say(line);
  }
  return 0;
}
