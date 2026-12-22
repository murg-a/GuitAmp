#include "guitamp/Midi.h"

#include "guitamp/Params.h"

namespace guitamp {

bool validMidiTarget(const std::string& t) {
  return t == kActionTap || t == kActionPrevious || t == kActionNext || findParam(t) != ParamId::Count;
}

MidiMode defaultMidiMode(const std::string& target) {
  const ParamId id = findParam(target);
  if (id == ParamId::Count) return MidiMode::Switch;
  if (id == ParamId::BendPosition) return MidiMode::Direct;
  switch (paramInfo(id).type) {
    case ParamType::Bool: return MidiMode::Switch;
    case ParamType::Choice: return MidiMode::Direct;
    default: return MidiMode::Pickup;
  }
}

std::vector<MidiBinding> defaultMidiMap() {
  static constexpr struct {
    int cc;
    const char* target;
  } kMap[] = {
      {7, "output.level"},      {11, "bend.position"},   {14, "amp.model"},     {20, "amp.gain"},
      {21, "amp.bass"},         {22, "amp.middle"},      {23, "amp.treble"},    {24, "amp.presence"},
      {25, "amp.master"},       {26, "gate.threshold"},  {27, "input.level"},   {28, "delay.time"},
      {29, "delay.mix"},        {30, "reverb.mix"},      {102, "bend.on"},      {103, "drop.on"},
      {104, "green.on"},        {105, "blue.on"},        {106, "chainsaw.on"},  {107, "wizard.on"},
      {108, "gate.on"},         {109, "eq.on"},          {110, "chorus.on"},    {111, "delay.on"},
      {112, "reverb.on"},       {113, kActionTap},       {114, "tuner.on"},     {115, kActionPrevious},
      {116, kActionNext},       {117, "amp.on"},         {118, "cab.on"},
  };
  std::vector<MidiBinding> map;
  for (const auto& m : kMap) map.push_back({m.cc, -1, m.target, defaultMidiMode(m.target), 0, 1});
  return map;
}

}  // namespace guitamp
