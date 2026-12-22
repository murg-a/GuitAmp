#include "NamAmp.h"

#include <algorithm>
#include <cmath>

#include "Filters.h"

namespace guitamp::dsp {
namespace {
constexpr int kFade = 1440;  // 30 ms a 48 kHz
constexpr double kTrim[NamAmp::kAmps][2] = {{-8.76, -8.71}, {6.03, 6.12}, {7.16, 7.30}};
}  // namespace

double namTrimDb(int amp, bool light) { return kTrim[amp][light ? 1 : 0]; }

NamAmp::NamAmp() {
  for (auto& s : slot_) s = std::make_unique<Slot>();
}

bool NamAmp::setWeights(int amp, const std::vector<float>& full, const std::vector<float>& lite) {
  auto& w = weights_[static_cast<size_t>(amp)];
  w.loaded = nam_a2full_load_weights(&w.full, full.data(), static_cast<int>(full.size())) == 0 &&
             nam_a2lite_load_weights(&w.lite, lite.data(), static_cast<int>(lite.size())) == 0;
  reset();
  return w.loaded;
}

void NamAmp::prepare(double sampleRate) {
  fs_ = sampleRate;
  convert_ = std::abs(fs_ - 48000) > 0.5;
  // Quanti campioni a 48 kHz possono uscire da un blocco.
  const int most = static_cast<int>(std::ceil(kMaxBlock * 48000 / fs_)) + 2;
  a_.assign(static_cast<size_t>(most), 0.f);
  b_.assign(static_cast<size_t>(std::max(most, kMaxBlock)), 0.f);
  if (convert_) {
    down_.setExtraDelay(0);
    down_.prepare(fs_, 48000, kMaxBlock);
    // Un blocco può produrre un campione in meno della media: la scorta lo copre.
    up_.setExtraDelay(static_cast<int>(std::ceil(48000 / fs_)) + 1);
    up_.prepare(48000, fs_, most);
  }
  reset();
}

void NamAmp::reset() {
  fadeLeft_ = 0;
  for (auto& s : slot_) s->amp = -1;
  down_.reset();
  up_.reset();
}

double NamAmp::latencySamples() const { return convert_ ? (down_.latency() + up_.latency()) * fs_ : 0; }

void NamAmp::start(Slot& s, int amp, bool light) {
  const auto& w = weights_[static_cast<size_t>(amp)];
  s.amp = amp;
  s.light = light;
  if (!w.loaded) return;
  if (light) {
    nam_a2lite_init(&s.lite, &w.lite, &s.liteState);
    nam_a2lite_prewarm(&s.lite);
  } else {
    nam_a2full_init(&s.full, &w.full, &s.fullState);
    nam_a2full_prewarm(&s.full);
  }
}

void NamAmp::select(int amp, bool light) {
  wantAmp_ = amp;
  wantLight_ = light;
  auto& cur = *slot_[static_cast<size_t>(active_)];
  if (cur.amp == amp && cur.light == light) return;
  if (cur.amp < 0) {
    start(cur, amp, light);
    return;
  }
  if (fadeLeft_ > 0) return;  // il cambio successivo aspetta la fine di questo
  active_ ^= 1;
  start(*slot_[static_cast<size_t>(active_)], amp, light);
  fadeLeft_ = kFade;
}

void NamAmp::run(Slot& s, const float* in, float* out, int n) {
  if (s.amp < 0 || !weights_[static_cast<size_t>(s.amp)].loaded) {
    std::fill_n(out, n, 0.f);
    return;
  }
  const float* i[1] = {in};
  float* o[1] = {out};
  if (s.light) nam_a2lite_process(&s.lite, i, o, n);
  else nam_a2full_process(&s.full, i, o, n);
  const float g = static_cast<float>(dbToGain(namTrimDb(s.amp, s.light)));
  for (int k = 0; k < n; ++k) out[k] *= g;
}

void NamAmp::processAt48k(const float* in, float* out, int n) {
  while (n > 0) {
    const int m = std::min(n, 64);
    float cur[64], old[64];
    run(*slot_[static_cast<size_t>(active_)], in, cur, m);
    if (fadeLeft_ > 0) {
      run(*slot_[static_cast<size_t>(active_ ^ 1)], in, old, m);
      for (int k = 0; k < m; ++k) {
        const float g = static_cast<float>(fadeLeft_) / kFade;
        cur[k] += g * (old[k] - cur[k]);
        if (fadeLeft_ > 0) --fadeLeft_;
      }
    }
    std::copy_n(cur, m, out);
    in += m;
    out += m;
    n -= m;
  }
}

void NamAmp::process(const float* in, float* out, int n) {
  if (fadeLeft_ == 0 && wantAmp_ >= 0) select(wantAmp_, wantLight_);
  if (!convert_) {
    processAt48k(in, out, n);
    return;
  }
  down_.push(in, n);
  const int m = down_.pull(a_.data(), static_cast<int>(a_.size()));
  processAt48k(a_.data(), b_.data(), m);
  up_.push(b_.data(), m);
  const int got = up_.pull(out, n);
  std::fill(out + got, out + n, 0.f);  // non succede: la scorta di up_ basta sempre
}

}  // namespace guitamp::dsp
