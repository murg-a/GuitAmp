// Le quattro distorsioni, modellate sul circuito e in ordine fisso:
// Green Scream, Blue Drive, Chainsaw Grit, Wizard Fuzz.
//
// La parte non lineare lavora a 4 volte la frequenza della scheda, con un filtro ellittico
// di ordine 10 (banda passante piatta fino a 0,4·fs, -80 dB da 0,5·fs) e l'antialiasing con
// antiderivata (ADAA) sui diodi. 0 dBFS vale 4 volt: così le soglie dei diodi e i guadagni
// degli stadi sono quelli dei circuiti veri.
//
// È la conversione di worklets/pedals.js del prototipo; un test controlla che suonino uguale.
#pragma once
#include <array>

#include "Filters.h"

namespace guitamp::dsp {

// Diodi nella retroazione di un operazionale: ginocchio morbido.
class SoftDiode {
public:
  explicit SoftDiode(double vd) : vd_(vd) {}
  double run(double u);
  void reset() { prev_ = 0; }

private:
  double vd_, prev_ = 0;
};

// Diodi verso massa e giunzioni dei transistor: più duro.
class TanhClip {
public:
  explicit TanhClip(double v, double bias = 0) : v_(v), bias_(bias), off_(std::tanh(bias)) { reset(); }
  double run(double u);
  void reset();

private:
  double v_, bias_, off_, prev_ = 0, prevF_ = 0;
};

// Le manopole vanno da 0 a 10. tick() lavora in volt, alla frequenza sovracampionata.
class GreenScream {
public:
  void update(double drive, double tone, double level, double fs);
  double tick(double x);
  void reset();

private:
  OnePole inHp_, clipHp_, fbLp_, toneLp_, toneHp_;
  SoftDiode clip_{0.55};
  double gain_ = 1, tilt_ = 0, out_ = 1;
};

class BlueDrive {
public:
  void update(double gain, double tone, double volume, double fs);
  double tick(double x);
  void reset();

private:
  OnePole inHp_, clipHp_, fbLp_, toneLp_, post_;
  SoftDiode clip_{1.1};
  double gain_ = 1, mix_ = 1, out_ = 1;
};

class ChainsawGrit {
public:
  void update(double low, double high, double dist, double tight, double level, double fs);
  double tick(double x);
  void reset();

private:
  OnePole inHp_, lp1_, hp2_, lp2_, post_, post2_;
  Biquad low_, high1_, high2_;
  TanhClip clip1_{0.6}, clip2_{0.6};
  double gain1_ = 1, out_ = 1;
};

class WizardFuzz {
public:
  void update(double sustain, double tone, double volume, double fs);
  double tick(double x);
  void reset();

private:
  OnePole inHp_, inLp_, hp1_, lp1_, hp2_, lp2_, toneLp_, toneHp_, outHp_;
  TanhClip clipIn_{1.6, 0.1}, clip1_{0.6, 0.08}, clip2_{0.6, 0.08}, clipOut_{4.5};
  double sustain_ = 1, t_ = 0.5, out_ = 1;
};

class Drives {
public:
  struct Settings {
    std::array<bool, 4> on;  // green, blue, chainsaw, wizard
    std::array<float, 3> green, blue, wizard;
    std::array<float, 5> chainsaw;  // low, high, dist, tight, level
    bool operator==(const Settings& o) const {
      return on == o.on && green == o.green && blue == o.blue && wizard == o.wizard && chainsaw == o.chainsaw;
    }
  };

  void prepare(double sampleRate);
  void reset();
  void set(const Settings& s);
  void process(float* x, int n);

private:
  // Cascata di biquad per salire e scendere di frequenza.
  class HalfBand {
  public:
    double run(double x);
    void reset() { z_ = {}; }

  private:
    std::array<std::array<double, 2>, 5> z_{};
  };

  double fs_ = 192000;
  bool first_ = true;
  Settings now_{};
  GreenScream green_;
  BlueDrive blue_;
  ChainsawGrit chainsaw_;
  WizardFuzz wizard_;
  std::array<Fader, 4> mix_;
  HalfBand up_, down_;
  Fader os_;  // dissolvenza tra segnale diretto e percorso sovracampionato
};

}  // namespace guitamp::dsp
