// Filtri elementari, condivisi da tutti i blocchi.
#pragma once
#include <algorithm>
#include <cmath>

namespace guitamp::dsp {

inline constexpr double kPi = 3.14159265358979323846;
// Aggiunta minuscola nei circuiti di retroazione: evita i numeri denormali, che rallentano
// molto il processore durante il silenzio (WebAssembly non sa azzerarli da solo).
inline constexpr double kAntiDenormal = 1e-20;

inline double dbToGain(double db) { return std::pow(10.0, db / 20.0); }

// Primo ordine, topologia TPT.
class OnePole {
public:
  void set(double fc, double fs) {
    const double g = std::tan(kPi * std::min(fc, fs * 0.45) / fs);
    g_ = g / (1 + g);
  }
  double lp(double x) {
    const double v = (x - s_) * g_;
    const double y = v + s_;
    s_ = y + v;
    return y;
  }
  double hp(double x) { return x - lp(x); }
  void reset() { s_ = 0; }

private:
  double g_ = 0, s_ = 0;
};

// Secondo ordine (RBJ Audio EQ Cookbook), forma diretta II trasposta.
class Biquad {
public:
  double run(double x) {
    const double y = b0_ * x + z1_;
    z1_ = b1_ * x - a1_ * y + z2_;
    z2_ = b2_ * x - a2_ * y;
    return y;
  }
  void reset() { z1_ = z2_ = 0; }

  void peak(double f, double q, double db, double fs) {
    const double A = std::pow(10.0, db / 40), w = omega(f, fs), c = std::cos(w);
    const double al = std::sin(w) / (2 * q);
    normalize(1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A);
  }
  void lowShelf(double f, double db, double fs) { shelf(f, db, fs, -1); }
  void highShelf(double f, double db, double fs) { shelf(f, db, fs, 1); }
  void lowPass(double f, double q, double fs) {
    const double w = omega(f, fs), c = std::cos(w), al = std::sin(w) / (2 * q);
    normalize((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
  }
  void highPass(double f, double q, double fs) {
    const double w = omega(f, fs), c = std::cos(w), al = std::sin(w) / (2 * q);
    normalize((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
  }

private:
  static double omega(double f, double fs) { return 2 * kPi * std::min(f, fs * 0.45) / fs; }
  // Pendenza S = 1, come i filtri shelf del browser usati dal prototipo.
  void shelf(double f, double db, double fs, int sign) {
    const double A = std::pow(10.0, db / 40), w = omega(f, fs), c = sign * std::cos(w);
    const double k = 2 * std::sqrt(A) * std::sin(w) / std::sqrt(2.0);
    normalize(A * ((A + 1) + (A - 1) * c + k), -2 * sign * A * ((A - 1) + (A + 1) * c),
              A * ((A + 1) + (A - 1) * c - k), (A + 1) - (A - 1) * c + k,
              2 * sign * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - k);
  }
  void normalize(double b0, double b1, double b2, double a0, double a1, double a2) {
    b0_ = b0 / a0;
    b1_ = b1 / a0;
    b2_ = b2 / a0;
    a1_ = a1 / a0;
    a2_ = a2 / a0;
  }
  double b0_ = 1, b1_ = 0, b2_ = 0, a1_ = 0, a2_ = 0, z1_ = 0, z2_ = 0;
};

// Rampa lineare per accendere e spegnere un blocco senza click.
class Fader {
public:
  void prepare(double fs, double seconds) { step_ = static_cast<float>(1 / (seconds * fs)); }
  void snap(bool on) { target_ = v_ = on ? 1.f : 0.f; }
  void set(bool on) { target_ = on ? 1.f : 0.f; }
  bool idle() const { return v_ == 0 && target_ == 0; }   // spento del tutto
  bool settled() const { return v_ == target_; }
  float value() const { return v_; }
  float next() {
    if (v_ < target_) v_ = std::min(target_, v_ + step_);
    else if (v_ > target_) v_ = std::max(target_, v_ - step_);
    return v_;
  }

private:
  float v_ = 0, target_ = 0, step_ = 1;
};

// Guadagno che va dal valore precedente a quello nuovo in span campioni, anche se arrivano
// in più riprese.
class Ramp {
public:
  void snap(double v) { v_ = v; }
  double value() const { return v_; }
  double step(double target, int span) const { return (target - v_) / span; }
  void apply(float* x, int n, double target, int span) {
    const double d = step(target, span);
    for (int i = 0; i < n; ++i) x[i] = static_cast<float>(x[i] * (v_ += d));
    if (n == span) v_ = target;
  }

private:
  double v_ = 1;
};

}  // namespace guitamp::dsp
