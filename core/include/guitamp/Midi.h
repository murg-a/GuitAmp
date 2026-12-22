// Mappa MIDI: quale messaggio muove quale comando. docs/TECNICO.md, sezione 7.
#pragma once
#include <string>
#include <vector>

namespace guitamp {

enum class MidiMode {
  Pickup,      // manopola: agisce solo quando raggiunge il valore attuale
  Direct,      // pedale d'espressione o selettore: agisce subito
  Switch,      // da 64 in su acceso, sotto spento
  Toggle,      // ogni pressione cambia stato
  Relative,    // encoder senza fine corsa: 1, 2… in su, 127, 126… in giù
  Relative64   // encoder: 65, 66… in su, 63, 62… in giù
};

// Comandi che non sono parametri. Si usano al posto dell'identificativo del parametro.
inline constexpr const char* kActionTap = "action.tap";
inline constexpr const char* kActionPrevious = "action.previous";
inline constexpr const char* kActionNext = "action.next";

struct MidiBinding {
  int cc = 0;
  int channel = -1;  // 0–15, -1 = tutti
  std::string target;
  MidiMode mode = MidiMode::Pickup;
  float min = 0, max = 1;  // parte della corsa; min > max inverte il verso
};

std::vector<MidiBinding> defaultMidiMap();
// Il modo più adatto a un comando, secondo il suo tipo.
MidiMode defaultMidiMode(const std::string& target);
bool validMidiTarget(const std::string& target);

}  // namespace guitamp
