// Formato unico dei preset (.guitamp), valido con ogni interfaccia: docs/TECNICO.md, sezione 6.
#pragma once
#include <array>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "guitamp/Params.h"

namespace guitamp {

struct Preset {
  static constexpr int kVersion = 1;

  std::string name, author;
  std::array<float, kParamCount> values;  // conta solo per i parametri con inPreset
  // IR dell'utente, se cab.model è "user": il file non viene mai incluso.
  std::string irName, irSha256;
  // Parametri che questa versione non conosce (nome e valore JSON): si conservano.
  std::vector<std::pair<std::string, std::string>> unknown;

  Preset();  // tutti i valori predefiniti
  float value(ParamId id) const { return values[static_cast<std::size_t>(index(id))]; }
  void set(ParamId id, float v) { values[static_cast<std::size_t>(index(id))] = sanitize(id, v); }

  // Restituisce una stringa vuota, o la spiegazione dell'errore.
  static std::string parse(std::string_view json, Preset& out);
  std::string dump() const;
};

}  // namespace guitamp
