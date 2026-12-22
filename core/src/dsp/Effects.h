// EQ a otto bande, microfoni della cassa, chorus, delay e riverbero.
#pragma once
#include <array>
#include <vector>

#include "Filters.h"

namespace guitamp::dsp {

// Toni dell'ampli: stessi filtri del prototipo.
class ToneStack {
public:
  void prepare(double fs);
  void set(float bass, float middle, float treble, float presence);  // 0..10, 5 = piatto
  void process(float* x, int n);
  void reset();

private:
  double fs_ = 48000;
  std::array<float, 4> now_{-1, -1, -1, -1};
  std::array<Biquad, 4> f_;
};

class GraphicEq {
public:
  static constexpr int kBands = 8;
  void prepare(double fs);
  void set(const std::array<float, kBands>& db);
  void process(float* x, int n);
  void reset();

private:
  double fs_ = 48000;
  std::array<float, kBands> now_{};
  std::array<Biquad, kBands> f_;
};

// Microfono virtuale davanti alla cassa. La IR è registrata in un punto solo: questi filtri
// spostano il microfono e, per il condensatore, ne cambiano il carattere. Il suono diretto
// non viene mai ritardato, così i due microfoni sommati non si cancellano.
class Mic {
public:
  explicit Mic(bool condenser) : condenser_(condenser) {}
  void prepare(double fs);
  void set(float position, float distanceCm);
  void process(const float* in, float* out, int n);
  void reset();

private:
  bool condenser_;
  double fs_ = 48000;
  float pos_ = -1, dist_ = -1;
  Biquad high_, body_, low_, air_, dip_;
  double refl_ = 0, direct_ = 1, delay_ = 1;
  std::vector<float> buf_;
  int w_ = 0;
};

class Chorus {
public:
  void prepare(double fs);
  void set(float rateHz, float depth, float mix);  // depth e mix 0..1
  void process(float* l, float* r, int n);
  // Tiene piena la linea di ritardo mentre l'effetto è spento: accendendolo suona subito.
  void feed(const float* mono, int n);
  void reset();

private:
  double fs_ = 48000, inc_ = 0, phase_ = 0, depth_ = 0, base_ = 0, dry_ = 1, wet_ = 0;
  std::vector<float> buf_;
  int mask_ = 0, w_ = 0;
};

// Delay di carattere analogico: ogni ripetizione è più scura della precedente. Cambiando il
// tempo le ripetizioni scivolano di tono, come su un nastro.
class Delay {
public:
  void prepare(double fs);
  void set(float timeMs, float repeats, float mix);  // repeats e mix 0..1
  void process(float* l, float* r, int n);
  void reset();

private:
  Fader entry_;  // dopo un azzeramento il segnale entra gradualmente
  double fs_ = 48000, target_ = 0, time_ = -1, glide_ = 0, fb_ = 0, mix_ = 0;
  std::array<std::vector<float>, 2> buf_;
  std::array<Biquad, 2> tone_;
  int mask_ = 0, w_ = 0;
};

// Riverbero a piastra calcolato (schema di Jon Dattorro, 1997): nessuna IR di terzi, e
// Decay e Tone si muovono mentre suoni.
class Plate {
public:
  void prepare(double fs);
  void set(float decaySeconds, float tone, float mix);  // tone 0..10, mix 0..1
  void process(float* l, float* r, int n);
  void reset();

private:
  struct Line {
    std::vector<float> b;
    int w = 0;
    void size(double samples);
    float at(int d) const;
    float atFrac(double d) const;
    void push(float x);
    float allpass(float x, int d, float g);
  };
  int len(double referenceSamples) const;

  Fader entry_;
  double fs_ = 48000, scale_ = 1;
  Line pre_;
  std::array<Line, 4> in_;
  std::array<int, 4> inLen_{};
  std::array<Line, 2> mod_, d1_, ap_, d2_;
  std::array<int, 2> d1Len_{}, apLen_{}, d2Len_{};
  std::array<double, 2> modLen_{};
  std::array<std::array<int, 7>, 2> tap_{};
  std::array<double, 2> damp_{}, loop_{};
  OnePole band_, lowCut_;
  double decay_ = 0.5, dampA_ = 0.5, mix_ = 0, level_ = 1, phase_ = 0, phaseInc_ = 0;
  int preLen_ = 0;
};

}  // namespace guitamp::dsp
