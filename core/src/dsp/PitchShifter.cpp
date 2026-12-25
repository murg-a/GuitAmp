#include "PitchShifter.h"

#include <algorithm>
#include <cmath>

namespace guitamp::dsp {

namespace {
constexpr double kPi = 3.14159265358979323846;
constexpr double kMinDelay = 2.0;  // l'interpolatore legge un campione oltre la testina
int nextPow2(int n) {
  int p = 1;
  while (p < n) p <<= 1;
  return p;
}
}  // namespace

void PitchShifter::prepare(double sampleRate) {
  fs_ = sampleRate;
  const auto ms = [&](double v) { return std::max(1, static_cast<int>(std::lround(v * 0.001 * fs_))); };
  minLag_ = ms(tuning_.minLagMs);
  baseLag_ = ms(tuning_.maxLagMs);
  deepLag_ = std::max(baseLag_, ms(tuning_.deepLagMs));
  setRatio(ratio_);
  window_ = ms(tuning_.windowMs);
  fade_ = ms(tuning_.fadeMs);
  attackFade_ = ms(tuning_.attackFadeMs);
  attackMin_ = ms(tuning_.attackMinMs);
  attackMax_ = ms(tuning_.attackMaxMs);
  searchEvery_ = ms(1.5);
  dec_ = std::max(1, static_cast<int>(std::lround(fs_ / 6000.0)));
  // Spazio per due salti, il tratto da confrontare e la dissolvenza.
  const int size = nextPow2(2 * deepLag_ + window_ + 4 * fade_ + 64);
  buf_.assign(static_cast<size_t>(size), 0.f);
  mask_ = size - 1;
  const int lowSize = nextPow2(size / dec_ + 8);
  low_.assign(static_cast<size_t>(lowSize), 0.f);
  lowMask_ = lowSize - 1;
  lpA_ = 1 - std::exp(-2 * kPi * 1800.0 / fs_);
  fastA_ = 1 - std::exp(-1 / (0.0005 * fs_));
  fastR_ = 1 - std::exp(-1 / (0.012 * fs_));
  slowA_ = 1 - std::exp(-1 / (0.030 * fs_));
  hpA_ = 1 - std::exp(-2 * kPi * 1500.0 / fs_);
  pickFastA_ = 1 - std::exp(-1 / (0.0008 * fs_));
  pickSlowA_ = 1 - std::exp(-1 / (0.012 * fs_));
  reset();
}

void PitchShifter::setRatio(double ratio) {
  ratio_ = ratio;
  const double down = -12 * std::log2(ratio);
  const double deep = std::clamp((down - 2) / 5, 0.0, 1.0);  // da 2 a 7 semitoni in giù
  maxLag_ = baseLag_ + static_cast<int>(deep * (deepLag_ - baseLag_));
}

void PitchShifter::reset() {
  std::fill(buf_.begin(), buf_.end(), 0.f);
  std::fill(low_.begin(), low_.end(), 0.f);
  w_ = lowW_ = decPhase_ = searchPhase_ = 0;
  delay_ = kMinDelay;
  fading_ = false;
  lp1_ = lp2_ = fast_ = slow_ = 0;
  hp1_ = hp2_ = pickFast_ = pickSlow_ = 0;
  holdoff_ = 0;
}

// Interpolazione di Lagrange a sei punti (quattro quando la testina è vicina al presente).
float PitchShifter::read(double delay) const {
  const double pos = static_cast<double>(w_) - delay;
  const double fl = std::floor(pos);
  const double t = pos - fl;
  const int i = static_cast<int>(fl);
  const auto at = [&](int k) { return static_cast<double>(buf_[static_cast<size_t>((i + k) & mask_)]); };
  if (delay < 3.0) {
    const double a = at(-1), b = at(0), c = at(1), d = at(2);
    const double c1 = c - a / 3 - b / 2 - d / 6;
    const double c2 = (a + c) / 2 - b;
    const double c3 = (d - a) / 6 + (b - c) / 2;
    return static_cast<float>(((c3 * t + c2) * t + c1) * t + b);
  }
  const double p2 = t + 2, p1 = t + 1, m1 = t - 1, m2 = t - 2, m3 = t - 3;
  return static_cast<float>(
      -at(-2) * p1 * t * m1 * m2 * m3 / 120 + at(-1) * p2 * t * m1 * m2 * m3 / 24 -
      at(0) * p2 * p1 * m1 * m2 * m3 / 12 + at(1) * p2 * p1 * t * m2 * m3 / 12 -
      at(2) * p2 * p1 * t * m1 * m3 / 24 + at(3) * p2 * p1 * t * m1 * m2 / 120);
}

double PitchShifter::fullRateCorrelation(double base, double candidate) const {
  const int a = w_ - static_cast<int>(std::lround(base));
  const int b = w_ - static_cast<int>(std::lround(candidate));
  double xy = 0, xx = 1e-12, yy = 1e-12;
  for (int k = 0; k < window_; k += 2) {
    const double x = buf_[static_cast<size_t>((a - k) & mask_)];
    const double y = buf_[static_cast<size_t>((b - k) & mask_)];
    xy += x * y;
    xx += x * x;
    yy += y * y;
  }
  return xy / std::sqrt(xx * yy);
}

void PitchShifter::startFade(double newDelay, double correlation, int length) {
  oldDelay_ = delay_;
  delay_ = newDelay;
  rho_ = std::clamp(correlation, 0.0, 1.0);
  fadePos_ = 0;
  fadeLen_ = length;
  fading_ = true;
}

void PitchShifter::search() {
  const double drift = 1 - ratio_;  // campioni di ritardo aggiunti per ogni campione
  const bool down = drift >= 0;
  // Corsa ancora disponibile prima di essere costretti a saltare.
  const double lower = kMinDelay + std::max(0.0, -drift) * (fade_ + searchEvery_) + 1;
  const double upper = maxLag_ + kMinDelay;
  int longest;
  double urgency;  // 0 = si può aspettare, 1 = bisogna saltare adesso
  if (down) {
    longest = std::min(maxLag_, static_cast<int>(delay_ - kMinDelay));
    urgency = (delay_ - kMinDelay) / (upper - kMinDelay);
  } else {
    longest = maxLag_;
    urgency = 1 - (delay_ - lower) / (0.2 * maxLag_);
  }
  // Scendendo non si salta finché c'è corsa: ogni salto in meno è un difetto in meno.
  if (longest < minLag_ || (down && urgency < 0.3)) return;
  if (!down && urgency < 0) return;

  const int l0 = std::max(1, minLag_ / dec_);
  const int l1 = longest / dec_;
  const int n = window_ / dec_;
  const int base = lowW_ - 1 - static_cast<int>(std::lround(delay_ / dec_));
  const int dir = down ? 1 : -1;  // scendendo si salta verso il presente, salendo verso il passato
  double xx = 1e-9;
  for (int k = 0; k < n; ++k) {
    const double x = low_[static_cast<size_t>((base - k) & lowMask_)];
    xx += x * x;
  }
  double bestScore = -2;
  int best = -1;
  for (int lag = l0; lag <= l1; ++lag) {
    double xy = 0, yy = 1e-9;
    for (int k = 0; k < n; ++k) {
      const double x = low_[static_cast<size_t>((base - k) & lowMask_)];
      const double y = low_[static_cast<size_t>((base + dir * lag - k) & lowMask_)];
      xy += x * y;
      yy += y * y;
    }
    const double c = xy / std::sqrt(xx * yy);
    // A parità di somiglianza conviene il salto lungo: meno salti al secondo.
    const double score = c + 0.02 * lag / l1;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  if (best < 0) return;
  const double approx = bestScore - 0.02 * best / l1;
  // Più la corsa è vicina alla fine, meno il punto di salto deve essere perfetto.
  const double need = urgency >= 0.97 ? -2 : 0.995 - 0.10 * std::max(0.0, urgency - 0.4);
  if (approx < need) return;

  double bestC = -2, bestDelay = delay_;
  for (int o = -dec_; o <= dec_; ++o) {
    const double cand = delay_ - dir * (best * dec_ + o);
    if (cand < kMinDelay || cand > 2.0 * maxLag_) continue;
    const double c = fullRateCorrelation(delay_, cand);
    if (c > bestC) {
      bestC = c;
      bestDelay = cand;
    }
  }
  if (bestC > -2) startFade(bestDelay, bestC, fade_);
}

// Una pennata si riconosce dal volume, dopo il silenzio, oppure dal colpo di plettro negli
// acuti: quello si vede anche quando la nota di prima suona ancora e il volume non sale.
bool PitchShifter::detectAttack(double x) {
  const double level = std::abs(x);
  fast_ += (level > fast_ ? fastA_ : fastR_) * (level - fast_);
  slow_ += slowA_ * (level - slow_);
  hp1_ += hpA_ * (x - hp1_) + 1e-20;
  const double h1 = x - hp1_;
  hp2_ += hpA_ * (h1 - hp2_) + 1e-20;
  const double h2 = h1 - hp2_;
  pickFast_ += pickFastA_ * (h2 * h2 - pickFast_);
  pickSlow_ += pickSlowA_ * (pickFast_ - pickSlow_);
  if (holdoff_ > 0) {
    --holdoff_;
    return false;
  }
  const bool louder = fast_ > 0.002 && fast_ > 3.0 * slow_;
  const bool picked = pickFast_ > 4e-7 && pickFast_ > 4.0 * pickSlow_;
  if (!louder && !picked) return false;
  holdoff_ = static_cast<int>(0.100 * fs_);  // un falso allarme rovina la nota più di una pennata persa
  return true;
}

// Salta poco prima della pennata, nel punto che continua meglio la nota che sta suonando.
void PitchShifter::jumpToAttack() {
  // Un salto appena iniziato si annulla: la testina nuova non si sente ancora, e porterebbe il
  // colpo in uscita a mezza dissolvenza.
  if (fading_ && 2 * fadePos_ < fadeLen_) delay_ = oldDelay_;
  const int margin = std::max(1, attackMin_ / 2);
  if (delay_ <= attackMin_ + margin) return;  // la testina è già lì
  const double limit = std::min<double>(attackMax_, delay_ - margin);
  double bestC = -2, bestDelay = attackMin_;
  for (double d = attackMin_; d <= limit; d += 4) {
    const double c = fullRateCorrelation(delay_, d);
    if (c > bestC) {
      bestC = c;
      bestDelay = d;
    }
  }
  startFade(bestDelay, bestC, attackFade_);
}

void PitchShifter::process(const float* in, float* out, int frames) {
  const bool unity = std::abs(ratio_ - 1) < 1e-4;
  const double drift = unity ? 0 : 1 - ratio_;
  for (int i = 0; i < frames; ++i) {
    const float x = in[i];
    w_ = (w_ + 1) & mask_;
    buf_[static_cast<size_t>(w_)] = x;
    lp1_ += lpA_ * (x - lp1_) + 1e-20;
    lp2_ += lpA_ * (lp1_ - lp2_);
    if (++decPhase_ >= dec_) {
      decPhase_ = 0;
      low_[static_cast<size_t>(lowW_)] = static_cast<float>(lp2_);
      lowW_ = (lowW_ + 1) & lowMask_;
    }

    const bool attack = detectAttack(x);
    delay_ += drift;
    if (fading_) oldDelay_ += drift;

    if (attack) {
      if (drift >= 0) jumpToAttack();
    } else if (!fading_ && ++searchPhase_ >= searchEvery_) {
      searchPhase_ = 0;
      if (!unity) search();
      else if (delay_ > kMinDelay + 1) startFade(kMinDelay, fullRateCorrelation(delay_, kMinDelay), fade_);
    }
    // Protezione: nessuna testina può superare il presente.
    delay_ = std::max(delay_, kMinDelay);

    if (fading_) {
      const double t = (fadePos_ + 0.5) / fadeLen_;
      const double b = 0.5 - 0.5 * std::cos(kPi * t);
      const double a = 1 - b;
      const double norm = 1 / std::sqrt(a * a + b * b + 2 * rho_ * a * b);
      out[i] = static_cast<float>(norm * (a * read(std::max(oldDelay_, kMinDelay)) + b * read(delay_)));
      if (++fadePos_ >= fadeLen_) fading_ = false;
    } else {
      out[i] = read(delay_);
    }
  }
}

}  // namespace guitamp::dsp
