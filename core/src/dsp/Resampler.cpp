#include "Resampler.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "Filters.h"

namespace guitamp::dsp {
namespace {

double bessel0(double x) {
  double sum = 1, term = 1;
  for (int k = 1; k < 40; ++k) {
    term *= (x / (2 * k)) * (x / (2 * k));
    sum += term;
  }
  return sum;
}

double kernel(double x, double half, double cutoff, double beta) {
  if (std::abs(x) >= half) return 0;
  const double a = kPi * x * cutoff;
  const double sinc = std::abs(a) < 1e-9 ? 1 : std::sin(a) / a;
  const double r = x / half;
  return cutoff * sinc * bessel0(beta * std::sqrt(1 - r * r)) / bessel0(beta);
}

}  // namespace

void Resampler::prepare(double from, double to, int maxInput) {
  from_ = from;
  step_ = from / to;
  const double cutoff = 0.92 * std::min(1.0, to / from);
  half_ = static_cast<int>(std::ceil(16 * std::max(1.0, from / to)));
  taps_ = 2 * half_;
  table_.assign(static_cast<size_t>((kPhases + 1) * taps_), 0.f);
  for (int p = 0; p <= kPhases; ++p) {
    double sum = 0;
    std::vector<double> h(static_cast<size_t>(taps_));
    for (int k = 0; k < taps_; ++k) {
      const double x = k - (half_ - 1) - static_cast<double>(p) / kPhases;
      sum += h[static_cast<size_t>(k)] = kernel(x, half_, cutoff, 7.0);
    }
    for (int k = 0; k < taps_; ++k)
      table_[static_cast<size_t>(p * taps_ + k)] = static_cast<float>(h[static_cast<size_t>(k)] / sum);
  }
  fifo_.assign(static_cast<size_t>(taps_ + extra_ + 4 * maxInput + 16), 0.f);
  reset();
}

void Resampler::reset() {
  std::fill(fifo_.begin(), fifo_.end(), 0.f);
  // Con half_ zeri davanti, il primo campione vero è al centro del filtro dopo half_ ingressi.
  count_ = taps_ - 1 + extra_;
  t_ = 0;
}

void Resampler::push(const float* in, int n) {
  std::copy_n(in, n, fifo_.begin() + count_);
  count_ += n;
}

int Resampler::pull(float* out, int maxOut) {
  int made = 0;
  while (made < maxOut) {
    const int i = static_cast<int>(t_);
    if (i + taps_ > count_) break;
    const double ph = (t_ - i) * kPhases;
    const int p = static_cast<int>(ph);
    const float f = static_cast<float>(ph - p);
    const float* a = &table_[static_cast<size_t>(p * taps_)];
    const float* b = a + taps_;
    const float* x = &fifo_[static_cast<size_t>(i)];
    float y = 0;
    for (int k = 0; k < taps_; ++k) y += x[k] * (a[k] + f * (b[k] - a[k]));
    out[made++] = y;
    t_ += step_;
  }
  const int used = std::min(static_cast<int>(t_), count_);
  if (used > 0) {
    std::memmove(fifo_.data(), fifo_.data() + used, static_cast<size_t>(count_ - used) * sizeof(float));
    count_ -= used;
    t_ -= used;
  }
  return made;
}

std::vector<float> Resampler::offline(const std::vector<float>& x, double from, double to) {
  if (from == to || x.empty()) return x;
  Resampler r;
  const int n = static_cast<int>(x.size());
  r.prepare(from, to, n);
  // Senza zeri davanti il primo campione in uscita coincide con il primo in ingresso.
  r.extra_ = -r.half_;
  r.reset();
  r.push(x.data(), n);
  const std::vector<float> silence(static_cast<size_t>(r.half_ + 1), 0.f);
  r.push(silence.data(), r.half_ + 1);
  std::vector<float> y(static_cast<size_t>(std::ceil(n * to / from)));
  r.pull(y.data(), static_cast<int>(y.size()));
  return y;
}

}  // namespace guitamp::dsp
