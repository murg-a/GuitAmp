#include "Fft.h"

#include <cmath>

#include "Filters.h"

namespace guitamp::dsp {

RealFft::RealFft(int size) : h_(size / 2) {
  const auto h = static_cast<size_t>(h_);
  rev_.resize(h);
  wr_.resize(h);
  wi_.resize(h);
  for (int i = 0, j = 0; i < h_; ++i) {
    rev_[static_cast<size_t>(i)] = j;
    int bit = h_ >> 1;
    for (; bit > 0 && (j & bit); bit >>= 1) j ^= bit;
    j |= bit;
  }
  for (int half = 1; half < h_; half <<= 1)
    for (int k = 0; k < half; ++k) {
      cs_.push_back(static_cast<float>(std::cos(kPi * k / half)));
      sn_.push_back(static_cast<float>(-std::sin(kPi * k / half)));
    }
  for (int k = 0; k <= h_; ++k) {
    pc_.push_back(static_cast<float>(std::cos(kPi * k / h_)));
    ps_.push_back(static_cast<float>(-std::sin(kPi * k / h_)));
  }
}

void RealFft::transform(float* re, float* im) const {
  const float* cs = cs_.data();
  const float* sn = sn_.data();
  for (int half = 1; half < h_; half <<= 1) {
    for (int start = 0; start < h_; start += 2 * half) {
      float* ar = re + start;
      float* ai = im + start;
      float* br = ar + half;
      float* bi = ai + half;
      for (int k = 0; k < half; ++k) {
        const float tr = br[k] * cs[k] - bi[k] * sn[k];
        const float ti = br[k] * sn[k] + bi[k] * cs[k];
        br[k] = ar[k] - tr;
        bi[k] = ai[k] - ti;
        ar[k] += tr;
        ai[k] += ti;
      }
    }
    cs += half;
    sn += half;
  }
}

void RealFft::forward(const float* x, float* re, float* im) {
  for (int i = 0; i < h_; ++i) {
    const auto r = static_cast<size_t>(rev_[static_cast<size_t>(i)]);
    wr_[r] = x[2 * i];
    wi_[r] = x[2 * i + 1];
  }
  transform(wr_.data(), wi_.data());
  for (int k = 0; k <= h_; ++k) {
    const auto a = static_cast<size_t>(k == h_ ? 0 : k), b = static_cast<size_t>(k == 0 ? 0 : h_ - k);
    const float er = 0.5f * (wr_[a] + wr_[b]), ei = 0.5f * (wi_[a] - wi_[b]);
    const float dr = 0.5f * (wi_[a] + wi_[b]), di = -0.5f * (wr_[a] - wr_[b]);
    const float c = pc_[static_cast<size_t>(k)], s = ps_[static_cast<size_t>(k)];
    re[k] = er + dr * c - di * s;
    im[k] = ei + dr * s + di * c;
  }
}

void RealFft::inverse(const float* re, const float* im, float* x) {
  // Coniugando ingresso e uscita la trasformata diretta fa anche quella inversa.
  for (int k = 0; k < h_; ++k) {
    const int m = h_ - k;
    const float er = 0.5f * (re[k] + re[m]), ei = 0.5f * (im[k] - im[m]);
    const float ar = 0.5f * (re[k] - re[m]), ai = 0.5f * (im[k] + im[m]);
    const float c = pc_[static_cast<size_t>(k)], s = -ps_[static_cast<size_t>(k)];
    const float dr = ar * c - ai * s, di = ar * s + ai * c;
    const auto r = static_cast<size_t>(rev_[static_cast<size_t>(k)]);
    wr_[r] = er - di;
    wi_[r] = -(ei + dr);
  }
  transform(wr_.data(), wi_.data());
  const float g = 1.f / static_cast<float>(h_);
  for (int i = 0; i < h_; ++i) {
    x[2 * i] = wr_[static_cast<size_t>(i)] * g;
    x[2 * i + 1] = -wi_[static_cast<size_t>(i)] * g;
  }
}

}  // namespace guitamp::dsp
