#include "Drives.h"

namespace guitamp::dsp {
namespace {

constexpr int kOversampling = 4;
constexpr double kVolts = 4;
constexpr double kLn2 = 0.69314718055994530942;

constexpr double kSos[5][5] = {
    {0.00043709252127111425, 0.0004617487147687844, 0.00043709252127111425, -1.5775484415396304, 0.6370320769684118},
    {1.0, -0.7841985949560875, 1.0, -1.5748018308661706, 0.730445042622495},
    {1.0, -1.2863228108399638, 1.0, -1.5734241898452892, 0.841907183847149},
    {1.0, -1.4423922676913197, 1.0, -1.5777213434383999, 0.9240877620538146},
    {1.0, -1.4928184823116069, 1.0, -1.5927480132956326, 0.9779258934823137},
};

double sq(double x) { return x * x; }
// Antiderivata di tanh, senza overflow.
double logCosh(double x) {
  const double a = std::abs(x);
  return a + std::log1p(std::exp(-2 * a)) - kLn2;
}
// Potenziometro logaritmico (curva "A").
double audioTaper(double t) { return (std::pow(10.0, 2 * t) - 1) / 99; }
// Level/Volume: 5 = volume invariato, 10 = +15 dB, 0 = muto.
double levelGain(double v) { return v <= 0.05 ? 0 : std::pow(10.0, (v >= 5 ? (v - 5) * 3 : (v - 5) * 5) / 20); }

}  // namespace

double SoftDiode::run(double u) {
  const double s = u / vd_, p = prev_, d = s - p;
  prev_ = s;
  // f(s) = s / sqrt(1 + s²), F(s) = sqrt(1 + s²)
  const double m = (s + p) / 2;
  const double y = std::abs(d) < 1e-5 ? m / std::sqrt(1 + m * m) : (std::sqrt(1 + s * s) - std::sqrt(1 + p * p)) / d;
  return vd_ * y;
}

void TanhClip::reset() {
  prev_ = bias_;
  prevF_ = logCosh(bias_);
}

double TanhClip::run(double u) {
  const double s = u / v_ + bias_, d = s - prev_, F = logCosh(s);
  const double y = std::abs(d) < 1e-5 ? std::tanh((s + prev_) / 2) : (F - prevF_) / d;
  prev_ = s;
  prevF_ = F;
  return v_ * (y - off_);
}

// ---------- Green Scream (Ibanez TS808) ----------

void GreenScream::update(double drive, double tone, double level, double fs) {
  inHp_.set(20, fs);
  clipHp_.set(720, fs);  // 4,7k + 47 nF: da qui la gobba sui medi
  const double r = 500e3 * audioTaper(drive / 10);
  gain_ = (51e3 + r) / 4.7e3;  // da 11 a 117
  fbLp_.set(1 / (2 * kPi * (51e3 + r) * 51e-12), fs);
  toneLp_.set(723, fs);
  toneHp_.set(1000, fs);
  tilt_ = std::pow(10.0, ((tone - 5) * 2.98) / 20) - 1;  // ±15 dB sopra il kHz
  out_ = levelGain(level) * 0.62;
}

double GreenScream::tick(double x) {
  x = inHp_.hp(x);
  // Uscita = ingresso + tensione sui diodi: i bassi passano puliti, a guadagno 1.
  const double u = fbLp_.lp(gain_ * clipHp_.hp(x));
  double y = toneLp_.lp(x + clip_.run(u));
  y += tilt_ * toneHp_.hp(y);
  return 4.5 * std::tanh(y / 4.5) * out_;  // alimentazione a 9 V
}

void GreenScream::reset() {
  for (auto* f : {&inHp_, &clipHp_, &fbLp_, &toneLp_, &toneHp_}) f->reset();
  clip_.reset();
}

// ---------- Blue Drive (Marshall Bluesbreaker, King of Tone) ----------

void BlueDrive::update(double gain, double tone, double volume, double fs) {
  inHp_.set(30, fs);
  clipHp_.set(160, fs);
  gain_ = 1.5 + 55 * audioTaper(gain / 10);
  fbLp_.set(6500, fs);
  toneLp_.set(1100, fs);
  mix_ = 0.2 + (tone / 10) * 1.1;
  post_.set(9000, fs);
  out_ = levelGain(volume) * 0.41;
}

double BlueDrive::tick(double x) {
  x = inHp_.hp(x);
  const double u = fbLp_.lp(gain_ * clipHp_.hp(x));
  // Una piccola asimmetria aggiunge armoniche pari.
  static const double offset = 0.15 / std::sqrt(1 + sq(0.15 / 1.1));
  const double y = x + clip_.run(u + 0.15) - offset;
  const double lp = toneLp_.lp(y);
  return post_.lp(lp + mix_ * (y - lp)) * out_;
}

void BlueDrive::reset() {
  for (auto* f : {&inHp_, &clipHp_, &fbLp_, &toneLp_, &post_}) f->reset();
  clip_.reset();
}

// ---------- Chainsaw Grit (Boss HM-2 giapponese, con in più Tight) ----------

void ChainsawGrit::update(double low, double high, double dist, double tight, double level, double fs) {
  const double k = tight / 10;  // 0 = originale, 1 = molto più controllato
  inHp_.set(70 + k * 90, fs);
  gain1_ = 2 + 400 * audioTaper(dist / 10);
  lp1_.set(7000, fs);
  hp2_.set(110, fs);
  lp2_.set(5200, fs);
  // Tight dimezza le spinte di Low e High, non i tagli.
  const auto boost = [k](double db) { return db > 0 ? db * (1 - 0.5 * k) : db; };
  const double lowDb = boost((low - 5) * 3), highDb = boost((high - 5) * 2.4);
  low_.peak(87 + k * 23, 1.1 + k * 0.5, lowDb, fs);
  high1_.peak(960, 1.4, highDb, fs);
  high2_.peak(1300, 1.4, highDb, fs);
  post_.set(8500 - k * 3000, fs);
  post2_.set(8500 - k * 3000, fs);
  out_ = levelGain(level) * 0.3 * (1 + 0.6 * k);  // Tight non abbassa il volume
}

double ChainsawGrit::tick(double x) {
  double u = clip1_.run(lp1_.lp(gain1_ * inHp_.hp(x)));
  u = clip2_.run(lp2_.lp(6 * hp2_.hp(u)));
  u = high2_.run(high1_.run(low_.run(u)));
  return post2_.lp(post_.lp(u)) * out_;
}

void ChainsawGrit::reset() {
  for (auto* f : {&inHp_, &lp1_, &hp2_, &lp2_, &post_, &post2_}) f->reset();
  for (auto* f : {&low_, &high1_, &high2_}) f->reset();
  clip1_.reset();
  clip2_.reset();
}

// ---------- Wizard Fuzz (Big Muff "Ram's Head") ----------

void WizardFuzz::update(double sustain, double tone, double volume, double fs) {
  inHp_.set(25, fs);
  inLp_.set(1600, fs);
  sustain_ = 0.03 + 0.97 * audioTaper(sustain / 10);
  hp1_.set(55, fs);
  lp1_.set(1780, fs);
  hp2_.set(94, fs);
  lp2_.set(1170, fs);
  toneLp_.set(408, fs);
  toneHp_.set(1800, fs);
  t_ = tone / 10;
  outHp_.set(40, fs);
  out_ = levelGain(volume) * 0.28;
}

double WizardFuzz::tick(double x) {
  double u = clipIn_.run(inLp_.lp(6.8 * inHp_.hp(x))) * sustain_;
  u = clip1_.run(14 * lp1_.lp(hp1_.hp(u)));
  u = clip2_.run(18 * lp2_.lp(hp2_.hp(u)));
  u = (1 - t_) * toneLp_.lp(u) + t_ * toneHp_.hp(u);
  return clipOut_.run(4.5 * outHp_.hp(u)) * out_;
}

void WizardFuzz::reset() {
  for (auto* f : {&inHp_, &inLp_, &hp1_, &lp1_, &hp2_, &lp2_, &toneLp_, &toneHp_, &outHp_}) f->reset();
  for (auto* c : {&clipIn_, &clip1_, &clip2_, &clipOut_}) c->reset();
}

// ---------- Catena ----------

double Drives::HalfBand::run(double x) {
  for (size_t i = 0; i < 5; ++i) {
    const auto& k = kSos[i];
    auto& s = z_[i];
    const double y = k[0] * x + s[0];
    s[0] = k[1] * x - k[3] * y + s[1];
    s[1] = k[2] * x - k[4] * y;
    x = y;
  }
  return x;
}

void Drives::prepare(double sampleRate) {
  fs_ = sampleRate * kOversampling;
  for (auto& m : mix_) m.prepare(fs_, 0.015);
  os_.prepare(sampleRate, 0.015);
  reset();
}

void Drives::reset() {
  green_.reset();
  blue_.reset();
  chainsaw_.reset();
  wizard_.reset();
  up_.reset();
  down_.reset();
  first_ = true;
}

void Drives::set(const Settings& s) {
  if (!first_ && s == now_) return;
  if (first_) {
    for (size_t i = 0; i < 4; ++i) mix_[i].snap(s.on[i]);
    os_.snap(s.on[0] || s.on[1] || s.on[2] || s.on[3]);
  } else {
    if (s.on[0] && mix_[0].idle()) green_.reset();
    if (s.on[1] && mix_[1].idle()) blue_.reset();
    if (s.on[2] && mix_[2].idle()) chainsaw_.reset();
    if (s.on[3] && mix_[3].idle()) wizard_.reset();
    for (size_t i = 0; i < 4; ++i) mix_[i].set(s.on[i]);
  }
  if (first_ || s.green != now_.green) green_.update(s.green[0], s.green[1], s.green[2], fs_);
  if (first_ || s.blue != now_.blue) blue_.update(s.blue[0], s.blue[1], s.blue[2], fs_);
  if (first_ || s.chainsaw != now_.chainsaw)
    chainsaw_.update(s.chainsaw[0], s.chainsaw[1], s.chainsaw[2], s.chainsaw[3], s.chainsaw[4], fs_);
  if (first_ || s.wizard != now_.wizard) wizard_.update(s.wizard[0], s.wizard[1], s.wizard[2], fs_);
  now_ = s;
  first_ = false;
}

void Drives::process(float* x, int n) {
  bool any = false;
  std::array<bool, 4> run{};
  for (size_t i = 0; i < 4; ++i) any |= (run[i] = !mix_[i].idle());
  os_.set(any);
  if (os_.idle()) return;

  const auto stage = [](auto& pedal, Fader& mix, double v) {
    const double m = mix.next();
    return m == 1 ? pedal.tick(v) : v + m * (pedal.tick(v) - v);
  };
  for (int i = 0; i < n; ++i) {
    const double dry = x[i];
    double y = 0;
    for (int s = 0; s < kOversampling; ++s) {
      double v = up_.run(s == 0 ? dry * kVolts * kOversampling : 0) + kAntiDenormal;
      if (run[0]) v = stage(green_, mix_[0], v);
      if (run[1]) v = stage(blue_, mix_[1], v);
      if (run[2]) v = stage(chainsaw_, mix_[2], v);
      if (run[3]) v = stage(wizard_, mix_[3], v);
      y = down_.run(v);
    }
    x[i] = static_cast<float>(dry + os_.next() * (y / kVolts - dry));
  }
  if (os_.idle()) {
    up_.reset();
    down_.reset();
  }
}

}  // namespace guitamp::dsp
