#include "Effects.h"

namespace guitamp::dsp {
namespace {

int nextPow2(int n) {
  int p = 1;
  while (p < n) p <<= 1;
  return p;
}

// Lettura con interpolazione cubica, delay >= 1.
float readCubic(const std::vector<float>& b, int mask, int w, double delay) {
  const double pos = w - delay, fl = std::floor(pos), t = pos - fl;
  const int i = static_cast<int>(fl);
  const auto at = [&](int k) { return static_cast<double>(b[static_cast<size_t>((i + k) & mask)]); };
  const double y0 = at(-1), y1 = at(0), y2 = at(1), y3 = at(2);
  const double c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return static_cast<float>(((c3 * t + c2) * t + c1) * t + y1);
}

}  // namespace

// ---------- Toni ed EQ ----------

void ToneStack::prepare(double fs) {
  fs_ = fs;
  now_ = {-1, -1, -1, -1};
  reset();
}
void ToneStack::reset() {
  for (auto& f : f_) f.reset();
}
void ToneStack::set(float bass, float middle, float treble, float presence) {
  const auto db = [](float v) { return (v - 5) * 2.4; };
  if (bass != now_[0]) f_[0].lowShelf(120, db(bass), fs_);
  if (middle != now_[1]) f_[1].peak(650, 0.8, db(middle), fs_);
  if (treble != now_[2]) f_[2].highShelf(2500, db(treble), fs_);
  if (presence != now_[3]) f_[3].highShelf(5000, db(presence), fs_);
  now_ = {bass, middle, treble, presence};
}
void ToneStack::process(float* x, int n) {
  for (int i = 0; i < n; ++i) {
    double y = x[i] + kAntiDenormal;
    for (auto& f : f_) y = f.run(y);
    x[i] = static_cast<float>(y);
  }
}

void GraphicEq::prepare(double fs) {
  fs_ = fs;
  now_.fill(1000);
  reset();
}
void GraphicEq::reset() {
  for (auto& f : f_) f.reset();
}
void GraphicEq::set(const std::array<float, kBands>& db) {
  static constexpr double kFreq[kBands] = {80, 160, 320, 640, 1250, 2500, 5000, 10000};
  for (size_t b = 0; b < kBands; ++b)
    if (db[b] != now_[b]) f_[b].peak(kFreq[b], 1.41, db[b], fs_);
  now_ = db;
}
void GraphicEq::process(float* x, int n) {
  for (int i = 0; i < n; ++i) {
    double y = x[i] + kAntiDenormal;
    for (auto& f : f_) y = f.run(y);
    x[i] = static_cast<float>(y);
  }
}

// ---------- Microfoni ----------

void Mic::prepare(double fs) {
  fs_ = fs;
  buf_.assign(static_cast<size_t>(nextPow2(static_cast<int>(0.004 * fs) + 8)), 0.f);
  pos_ = dist_ = -1;
  // Condensatore a confronto con un dinamico: più aria in alto, meno spinta sulle presenze,
  // un po' più di fondo.
  air_.highShelf(8000, condenser_ ? 3.5 : 0, fs);
  dip_.peak(4200, 0.9, condenser_ ? -2.5 : 0, fs);
  reset();
}
void Mic::reset() {
  for (auto* f : {&high_, &body_, &low_, &air_, &dip_}) f->reset();
  std::fill(buf_.begin(), buf_.end(), 0.f);
  w_ = 0;
}
void Mic::set(float position, float cm) {
  if (position == pos_ && cm == dist_) return;
  pos_ = position;
  dist_ = cm;
  const double d = (cm - 1) / 3;  // la scala 0..10 del prototipo
  high_.highShelf(2500, (3 - position) * 1.2, fs_);   // centro brillante, bordo scuro
  body_.peak(1200, 0.8, (position - 3) * 0.35, fs_);
  low_.lowShelf(180, (2 - d) * 0.9 + (condenser_ ? 1 : 0), fs_);  // prossimità
  refl_ = std::max(0.0, d - 2) * 0.04;  // prima riflessione, solo da lontano
  direct_ = 1 / (1 + refl_);
  delay_ = std::max(1.0, (0.00025 + d * 0.00012) * fs_);
}
void Mic::process(const float* in, float* out, int n) {
  const int mask = static_cast<int>(buf_.size()) - 1;
  for (int i = 0; i < n; ++i) {
    double y = low_.run(body_.run(high_.run(in[i] + kAntiDenormal)));
    if (condenser_) y = dip_.run(air_.run(y));
    w_ = (w_ + 1) & mask;
    buf_[static_cast<size_t>(w_)] = static_cast<float>(y);
    const int di = static_cast<int>(delay_);
    const double t = delay_ - di;
    const double a = buf_[static_cast<size_t>((w_ - di) & mask)], b = buf_[static_cast<size_t>((w_ - di - 1) & mask)];
    out[i] = static_cast<float>(direct_ * y + refl_ * (a + t * (b - a)));
  }
}

// ---------- Chorus ----------

void Chorus::prepare(double fs) {
  fs_ = fs;
  const int size = nextPow2(static_cast<int>(0.030 * fs));
  buf_.assign(static_cast<size_t>(size), 0.f);
  mask_ = size - 1;
  base_ = 0.009 * fs;
  reset();
}
void Chorus::reset() {
  std::fill(buf_.begin(), buf_.end(), 0.f);
  w_ = 0;
  phase_ = 0;
}
void Chorus::set(float rate, float depth, float mix) {
  inc_ = rate / fs_;
  // A parità di Depth l'oscillazione di tono resta la stessa quando Rate sale.
  depth_ = depth * 0.0045 * fs_ / std::max(1.0, rate / 0.8);
  dry_ = 1 - 0.5 * mix;
  wet_ = 0.75 * mix;
}
void Chorus::process(float* l, float* r, int n) {
  for (int i = 0; i < n; ++i) {
    w_ = (w_ + 1) & mask_;
    buf_[static_cast<size_t>(w_)] = 0.5f * (l[i] + r[i]);
    phase_ += inc_;
    if (phase_ >= 1) phase_ -= 1;
    const double a = base_ + depth_ * std::sin(2 * kPi * phase_);
    const double b = base_ + depth_ * std::cos(2 * kPi * phase_);
    l[i] = static_cast<float>(dry_ * l[i] + wet_ * readCubic(buf_, mask_, w_, a));
    r[i] = static_cast<float>(dry_ * r[i] + wet_ * readCubic(buf_, mask_, w_, b));
  }
}

void Chorus::feed(const float* mono, int n) {
  for (int i = 0; i < n; ++i) {
    w_ = (w_ + 1) & mask_;
    buf_[static_cast<size_t>(w_)] = mono[i];
  }
}

// ---------- Delay ----------

void Delay::prepare(double fs) {
  fs_ = fs;
  const int size = nextPow2(static_cast<int>(1.6 * fs));
  for (auto& b : buf_) b.assign(static_cast<size_t>(size), 0.f);
  mask_ = size - 1;
  glide_ = 1 - std::exp(-1 / (0.05 * fs));
  // Stesso filtro del prototipo: nel browser la Q dei passa-basso è in dB.
  for (auto& t : tone_) t.lowPass(3500, dbToGain(0.7), fs);
  time_ = -1;
  reset();
}
void Delay::reset() {
  for (auto& b : buf_) std::fill(b.begin(), b.end(), 0.f);
  for (auto& t : tone_) t.reset();
  w_ = 0;
  time_ = -1;
  entry_.prepare(fs_, 0.01);
  entry_.snap(false);
  entry_.set(true);
}
void Delay::set(float timeMs, float repeats, float mix) {
  target_ = timeMs * 0.001 * fs_;
  if (time_ < 0) time_ = target_;
  fb_ = repeats;
  mix_ = mix;
}
void Delay::process(float* l, float* r, int n) {
  for (int i = 0; i < n; ++i) {
    time_ += glide_ * (target_ - time_);
    const float g = entry_.next();
    w_ = (w_ + 1) & mask_;
    float* x[2] = {&l[i], &r[i]};
    for (size_t c = 0; c < 2; ++c) {
      // Il campione corrente non è ancora scritto, ma il ritardo minimo è di 40 ms.
      const double wet = tone_[c].run(readCubic(buf_[c], mask_, w_, time_) + kAntiDenormal);
      buf_[c][static_cast<size_t>(w_)] = static_cast<float>(g * *x[c] + fb_ * wet);
      *x[c] = static_cast<float>(*x[c] + mix_ * wet);
    }
  }
}

// ---------- Riverbero ----------

namespace {
constexpr double kPlateRate = 29761;  // frequenza dello schema originale
constexpr double kInLen[4] = {142, 107, 379, 277};
constexpr double kModLen[2] = {672, 908};
constexpr double kD1Len[2] = {4453, 4217};
constexpr double kApLen[2] = {1800, 2656};
constexpr double kD2Len[2] = {3720, 3163};
// Prese d'uscita: per ogni canale, tre linee dell'altro lato e tre dello stesso.
constexpr double kTap[2][7] = {{266, 2974, 1913, 1996, 1990, 187, 1066}, {353, 3627, 1228, 2673, 2111, 335, 121}};
}  // namespace

void Plate::Line::size(double samples) {
  b.assign(static_cast<size_t>(nextPow2(static_cast<int>(samples) + 4)), 0.f);
  w = 0;
}
float Plate::Line::at(int d) const { return b[static_cast<size_t>((w - d) & (static_cast<int>(b.size()) - 1))]; }
float Plate::Line::atFrac(double d) const {
  const int i = static_cast<int>(d);
  const float t = static_cast<float>(d - i), a = at(i);
  return a + t * (at(i + 1) - a);
}
void Plate::Line::push(float x) {
  w = (w + 1) & (static_cast<int>(b.size()) - 1);
  b[static_cast<size_t>(w)] = x;
}
float Plate::Line::allpass(float x, int d, float g) {
  const float z = at(d - 1);  // d campioni prima di quello che sta per essere scritto
  const float v = x - g * z;
  push(v);
  return z + g * v;
}

int Plate::len(double s) const { return std::max(1, static_cast<int>(std::lround(s * scale_))); }

void Plate::prepare(double fs) {
  fs_ = fs;
  scale_ = fs / kPlateRate;
  preLen_ = static_cast<int>(0.012 * fs);
  pre_.size(preLen_);
  for (size_t i = 0; i < 4; ++i) in_[i].size(inLen_[i] = len(kInLen[i]));
  for (size_t i = 0; i < 2; ++i) {
    modLen_[i] = kModLen[i] * scale_;
    mod_[i].size(modLen_[i] + 20 * scale_);
    d1_[i].size(d1Len_[i] = len(kD1Len[i]));
    ap_[i].size(apLen_[i] = len(kApLen[i]));
    d2_[i].size(d2Len_[i] = len(kD2Len[i]));
    for (size_t k = 0; k < 7; ++k) tap_[i][k] = len(kTap[i][k]);
  }
  phaseInc_ = 0.7 / fs;
  lowCut_.set(200, fs);
  reset();
}

void Plate::reset() {
  const auto clear = [](Line& l) { std::fill(l.b.begin(), l.b.end(), 0.f); };
  clear(pre_);
  for (auto& l : in_) clear(l);
  for (auto* g : {&mod_, &d1_, &ap_, &d2_})
    for (auto& l : *g) clear(l);
  damp_ = {};
  loop_ = {};
  band_.reset();
  lowCut_.reset();
  phase_ = 0;
  entry_.prepare(fs_, 0.01);
  entry_.snap(false);
  entry_.set(true);
}

void Plate::set(float seconds, float tone, float mix) {
  // Il giro completo dura circa 0,725 s e attraversa quattro volte il guadagno.
  decay_ = std::pow(10.0, -3 * 0.725 / 4 / seconds);
  const double cut = 1200 * std::pow(11.0, tone / 10);  // da 1,2 a 13 kHz
  dampA_ = 1 - std::exp(-2 * kPi * std::min(cut * 1.3, 0.45 * fs_) / fs_);
  band_.set(2.4 * cut, fs_);
  mix_ = mix;
  level_ = 1.02 * std::sqrt(1 - decay_ * decay_);  // stesso volume a ogni Decay, e del prototipo
}

void Plate::process(float* l, float* r, int n) {
  const float decay = static_cast<float>(decay_);
  for (int i = 0; i < n; ++i) {
    pre_.push(static_cast<float>(band_.lp(lowCut_.hp(0.5 * entry_.next() * (l[i] + r[i]) + kAntiDenormal))));
    float x = pre_.at(preLen_);
    x = in_[0].allpass(x, inLen_[0], 0.75f);
    x = in_[1].allpass(x, inLen_[1], 0.75f);
    x = in_[2].allpass(x, inLen_[2], 0.625f);
    x = in_[3].allpass(x, inLen_[3], 0.625f);

    phase_ += phaseInc_;
    if (phase_ >= 1) phase_ -= 1;
    const double lfo[2] = {std::sin(2 * kPi * phase_), std::cos(2 * kPi * phase_)};
    double next[2];
    for (size_t s = 0; s < 2; ++s) {
      float v = x + decay * static_cast<float>(loop_[s ^ 1]);
      // Primo passa-tutto, con una lentissima modulazione che toglie il suono metallico.
      const float z = mod_[s].atFrac(modLen_[s] + 8 * scale_ * lfo[s] - 1);
      const float u = v + 0.7f * z;
      mod_[s].push(u);
      v = z - 0.7f * u;
      const float a = d1_[s].at(d1Len_[s] - 1);
      d1_[s].push(v);
      damp_[s] += dampA_ * (a - damp_[s]) + kAntiDenormal;
      v = ap_[s].allpass(static_cast<float>(damp_[s]) * decay, apLen_[s], 0.5f);
      next[s] = d2_[s].at(d2Len_[s] - 1);
      d2_[s].push(v);
    }
    loop_ = {next[0], next[1]};

    float y[2];
    for (size_t c = 0; c < 2; ++c) {
      const size_t o = c ^ 1;  // il canale sinistro ascolta soprattutto il lato destro
      const auto& t = tap_[c];
      y[c] = d1_[o].at(t[0]) + d1_[o].at(t[1]) - ap_[o].at(t[2]) + d2_[o].at(t[3]) - d1_[c].at(t[4]) -
             ap_[c].at(t[5]) - d2_[c].at(t[6]);
    }
    const float g = static_cast<float>(mix_ * level_);
    l[i] += g * y[0];
    r[i] += g * y[1];
  }
}

}  // namespace guitamp::dsp
