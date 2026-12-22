// Il motore audio. Non sa nulla di interfacce, file o schede audio: riceve campioni e
// parametri, restituisce campioni e livelli.
//
// Thread:
//  - process() gira nel thread audio: non alloca memoria, non aspetta e non legge file;
//  - setParameter(), parameter() e meters() si possono chiamare da qualsiasi thread;
//  - loadCab() si può chiamare mentre l'audio gira, da un solo thread alla volta;
//  - prepare(), reset() e loadAmp() vanno chiamati quando process() non è in corso.
#pragma once
#include <memory>
#include <string>
#include <string_view>
#include <vector>

#include "guitamp/Params.h"

namespace guitamp {

struct Meters {
  // Picchi dall'ultima lettura, lineari (1 = 0 dBFS).
  float input = 0, outputLeft = 0, outputRight = 0;
  bool gateOpen = true;
  float tunerHz = 0;  // 0 se l'accordatore è spento o non sente una nota chiara
};

class Engine {
public:
  Engine();
  ~Engine();
  Engine(const Engine&) = delete;
  Engine& operator=(const Engine&) = delete;

  // Restituisce una stringa vuota, o la spiegazione dell'errore. nam è il testo del file.
  std::string loadAmp(Amp amp, std::string_view nam);
  // Mono, al massimo un secondo. Il volume viene pareggiato.
  void loadCab(Cab cab, const std::vector<float>& ir, double sampleRate);
  bool hasCab(Cab cab) const;

  void prepare(double sampleRate);
  void reset();

  // Il valore viene riportato nell'intervallo del parametro.
  void setParameter(ParamId id, float value);
  float parameter(ParamId id) const;

  // Ingresso mono, uscita stereo. Qualsiasi numero di campioni; in può coincidere con outL.
  void process(const float* in, float* outL, float* outR, int frames);

  Meters meters();
  // Ritardo aggiunto adesso dal motore, in campioni, senza contare i filtri.
  double latencySamples() const;

private:
  struct Impl;
  std::unique_ptr<Impl> d_;
};

}  // namespace guitamp
