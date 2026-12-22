#include "Tuner.h"

#include <algorithm>

namespace guitamp::dsp {

void Tuner::prepare(double fs) {
  dec_ = std::max(1, static_cast<int>(std::lround(fs / 12000)));
  rate_ = fs / dec_;
  lp1_.lowPass(1500, 0.54, fs);
  lp2_.lowPass(1500, 1.31, fs);
  ring_.assign(kWindow, 0.f);
  time_.assign(2 * kWindow, 0.f);
  corr_.assign(2 * kWindow, 0.f);
  re_.assign(static_cast<size_t>(fft_.bins()), 0.f);
  im_.assign(re_.size(), 0.f);
  reset();
}

void Tuner::reset() {
  std::fill(ring_.begin(), ring_.end(), 0.f);
  lp1_.reset();
  lp2_.reset();
  phase_ = w_ = since_ = 0;
  freq_ = 0;
}

void Tuner::process(const float* x, int n) {
  for (int i = 0; i < n; ++i) {
    const double y = lp2_.run(lp1_.run(x[i] + kAntiDenormal));
    if (++phase_ < dec_) continue;
    phase_ = 0;
    ring_[static_cast<size_t>(w_)] = static_cast<float>(y);
    w_ = (w_ + 1) % kWindow;
    if (++since_ >= 600) {  // venti misure al secondo
      since_ = 0;
      analyze();
    }
  }
}

// Autocorrelazione normalizzata (metodo di McLeod): il primo picco quasi alto quanto il
// massimo dà il periodo.
void Tuner::analyze() {
  double energy = 0;
  for (int i = 0; i < kWindow; ++i) {
    const float v = ring_[static_cast<size_t>((w_ + i) % kWindow)];
    time_[static_cast<size_t>(i)] = v;
    energy += static_cast<double>(v) * v;
  }
  std::fill(time_.begin() + kWindow, time_.end(), 0.f);
  if (energy / kWindow < 1e-7) {  // -70 dBFS
    freq_ = 0;
    return;
  }
  fft_.forward(time_.data(), re_.data(), im_.data());
  for (size_t k = 0; k < re_.size(); ++k) {
    re_[k] = re_[k] * re_[k] + im_[k] * im_[k];
    im_[k] = 0;
  }
  fft_.inverse(re_.data(), im_.data(), corr_.data());

  const int maxLag = std::min(kWindow / 2, static_cast<int>(rate_ / 26));
  double m = 2 * energy, best = 0;
  const auto nsdf = corr_.data();
  for (int t = 0; t <= maxLag; ++t) {
    const double r = nsdf[t];
    nsdf[t] = static_cast<float>(m > 1e-12 ? 2 * r / m : 0);
    const double a = time_[static_cast<size_t>(t)], b = time_[static_cast<size_t>(kWindow - 1 - t)];
    m -= a * a + b * b;
  }
  int t = 1;
  while (t < maxLag && nsdf[t] > 0) ++t;  // salta il picco a ritardo zero
  const int first = t;
  for (; t < maxLag; ++t) best = std::max(best, static_cast<double>(nsdf[t]));
  if (best < 0.8) {
    freq_ = 0;
    return;
  }
  for (t = std::max(first, 1); t < maxLag; ++t) {
    if (nsdf[t] < 0.93 * best || nsdf[t] < nsdf[t - 1] || nsdf[t] < nsdf[t + 1]) continue;
    const double a = nsdf[t - 1], b = nsdf[t], c = nsdf[t + 1], den = a - 2 * b + c;
    const double lag = t + (std::abs(den) > 1e-12 ? 0.5 * (a - c) / den : 0);
    freq_ = rate_ / lag;
    return;
  }
  freq_ = 0;
}

}  // namespace guitamp::dsp
