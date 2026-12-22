#include "Convolver.h"

#include <algorithm>
#include <cstring>

namespace guitamp::dsp {

ImpulseResponse::ImpulseResponse(const std::vector<float>& ir) {
  const int n = static_cast<int>(ir.size());
  for (int i = 0; i < std::min(n, kHead); ++i) head_[kHead - 1 - i] = ir[static_cast<size_t>(i)];
  mid_ = build(ir, kHead, kHead, std::min(n, kTail));
  tail_ = build(ir, kTail, kTail, n);
}

ImpulseResponse::Stage ImpulseResponse::build(const std::vector<float>& ir, int block, int from, int to) {
  Stage s;
  if (to <= from) return s;
  s.parts = (to - from + block - 1) / block;
  RealFft fft(2 * block);
  const auto bins = static_cast<size_t>(fft.bins());
  s.re.resize(bins * static_cast<size_t>(s.parts));
  s.im.resize(s.re.size());
  std::vector<float> t(static_cast<size_t>(2 * block));
  for (int p = 0; p < s.parts; ++p) {
    std::fill(t.begin(), t.end(), 0.f);
    const int a = from + p * block, b = std::min(a + block, to);
    std::copy(ir.begin() + a, ir.begin() + b, t.begin());
    fft.forward(t.data(), &s.re[bins * static_cast<size_t>(p)], &s.im[bins * static_cast<size_t>(p)]);
  }
  return s;
}

Convolver::Convolver() : mid_(ImpulseResponse::kHead), tail_(ImpulseResponse::kTail) {}

void Convolver::prepare(int maxLength) {
  hist_.assign(2 * kHistory, 0.f);
  const auto init = [](Stage& s, int length) {
    s.slots = std::max(1, (length + s.block - 1) / s.block);
    const auto bins = static_cast<size_t>(s.fft.bins());
    s.re.assign(bins * static_cast<size_t>(s.slots), 0.f);
    s.im.assign(s.re.size(), 0.f);
    s.time.assign(static_cast<size_t>(2 * s.block), 0.f);
    s.sumRe.assign(bins, 0.f);
    s.sumIm.assign(bins, 0.f);
    for (auto& o : s.out) o.assign(static_cast<size_t>(s.block), 0.f);
  };
  init(mid_, ImpulseResponse::kTail);
  init(tail_, maxLength);
  cur_ = old_ = nullptr;
  fadeLeft_ = 0;
  reset();
}

void Convolver::reset() {
  std::fill(hist_.begin(), hist_.end(), 0.f);
  w_ = 0;
  for (auto* s : {&mid_, &tail_}) {
    std::fill(s->re.begin(), s->re.end(), 0.f);
    std::fill(s->im.begin(), s->im.end(), 0.f);
    for (auto& o : s->out) std::fill(o.begin(), o.end(), 0.f);
    s->pos = 0;
  }
}

void Convolver::setIr(const ImpulseResponse* ir, int fadeSamples) {
  old_ = cur_;
  cur_ = ir;
  if (old_ && fadeSamples > 0) fadeLeft_ = fadeLen_ = fadeSamples;
  else old_ = nullptr;
  // Gli spettri dell'ingresso ci sono già: basta ricalcolare il blocco in corso.
  std::swap(mid_.out[0], mid_.out[1]);
  std::swap(tail_.out[0], tail_.out[1]);
  if (cur_) {
    render(mid_, cur_->mid_, mid_.out[0]);
    render(tail_, cur_->tail_, tail_.out[0]);
  }
}

void Convolver::push(Stage& s) {
  const int len = 2 * s.block;
  std::copy_n(&hist_[static_cast<size_t>(w_ + kHistory - len)], len, s.time.data());
  s.pos = s.pos == 0 ? s.slots - 1 : s.pos - 1;
  const auto o = static_cast<size_t>(s.pos) * static_cast<size_t>(s.fft.bins());
  s.fft.forward(s.time.data(), &s.re[o], &s.im[o]);
  if (cur_) render(s, &s == &mid_ ? cur_->mid_ : cur_->tail_, s.out[0]);
  if (old_) render(s, &s == &mid_ ? old_->mid_ : old_->tail_, s.out[1]);
}

void Convolver::render(Stage& s, const ImpulseResponse::Stage& h, std::vector<float>& out) {
  const int bins = s.fft.bins();
  const int parts = std::min(h.parts, s.slots);
  if (parts == 0) {
    std::fill(out.begin(), out.end(), 0.f);
    return;
  }
  float* sr = s.sumRe.data();
  float* si = s.sumIm.data();
  std::fill_n(sr, bins, 0.f);
  std::fill_n(si, bins, 0.f);
  for (int p = 0; p < parts; ++p) {
    const auto xo = static_cast<size_t>((s.pos + p) % s.slots) * static_cast<size_t>(bins);
    const auto ho = static_cast<size_t>(p) * static_cast<size_t>(bins);
    const float* xr = &s.re[xo];
    const float* xi = &s.im[xo];
    const float* hr = &h.re[ho];
    const float* hi = &h.im[ho];
    for (int k = 0; k < bins; ++k) {
      sr[k] += xr[k] * hr[k] - xi[k] * hi[k];
      si[k] += xr[k] * hi[k] + xi[k] * hr[k];
    }
  }
  s.fft.inverse(sr, si, s.time.data());
  std::copy_n(&s.time[static_cast<size_t>(s.block)], s.block, out.data());
}

float Convolver::headSum(const ImpulseResponse& ir) const {
  const float* x = &hist_[static_cast<size_t>(w_ + kHistory - ImpulseResponse::kHead)];
  // Quattro somme parziali: il compilatore le mette in un registro vettoriale.
  float a[4] = {};
  for (int k = 0; k < ImpulseResponse::kHead; k += 4)
    for (int j = 0; j < 4; ++j) a[j] += x[k + j] * ir.head_[k + j];
  return a[0] + a[1] + a[2] + a[3];
}

void Convolver::process(const float* in, float* out, int n) {
  for (int i = 0; i < n; ++i) {
    const auto midAt = static_cast<size_t>(w_ % mid_.block), tailAt = static_cast<size_t>(w_ % tail_.block);
    hist_[static_cast<size_t>(w_)] = hist_[static_cast<size_t>(w_ + kHistory)] = in[i];
    // w_ indica la posizione dopo l'ultimo campione scritto.
    ++w_;
    float y = cur_ ? headSum(*cur_) + mid_.out[0][midAt] + tail_.out[0][tailAt] : 0.f;
    if (fadeLeft_ > 0) {
      const float z = headSum(*old_) + mid_.out[1][midAt] + tail_.out[1][tailAt];
      const float g = static_cast<float>(fadeLeft_) / static_cast<float>(fadeLen_);
      y += g * (z - y);
      if (--fadeLeft_ == 0) old_ = nullptr;
    }
    out[i] = y;
    if (w_ % mid_.block == 0) push(mid_);
    if (w_ % tail_.block == 0) push(tail_);
    if (w_ == kHistory) w_ = 0;
  }
}

}  // namespace guitamp::dsp
