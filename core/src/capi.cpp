#include "guitamp/capi.h"

#include "Json.h"
#include "Wav.h"
#include "guitamp/Controller.h"

using namespace guitamp;

struct ga_engine {
  Engine engine;
  Controller controller{engine};
  std::string text;
  const char* give(std::string s) {
    text = std::move(s);
    return text.c_str();
  }
};

extern "C" {

ga_engine* ga_create(double rate) {
  auto* e = new ga_engine;
  e->engine.prepare(rate);
  return e;
}
void ga_destroy(ga_engine* e) { delete e; }
void ga_prepare(ga_engine* e, double rate) { e->engine.prepare(rate); }

const char* ga_load_amp(ga_engine* e, int amp, const char* nam, int size) {
  if (amp < 0 || amp >= static_cast<int>(Amp::Count) || size < 0) return e->give("ampli sconosciuto");
  return e->give(e->engine.loadAmp(static_cast<Amp>(amp), {nam, static_cast<size_t>(size)}));
}
const char* ga_load_cab(ga_engine* e, int cab, const uint8_t* data, int size) {
  Wav wav;
  if (cab < 0 || cab >= static_cast<int>(Cab::User)) return e->give("cassa sconosciuta");
  if (size < 0 || !readWav(data, static_cast<size_t>(size), wav)) return e->give("il file non è un .wav leggibile");
  e->engine.loadCab(static_cast<Cab>(cab), wav.samples, wav.sampleRate);
  return e->give({});
}
const char* ga_load_user_ir(ga_engine* e, const char* name, const uint8_t* wav, int size, int select) {
  return e->give(e->controller.loadUserIr(name, wav, static_cast<size_t>(size < 0 ? 0 : size), select != 0));
}

void ga_process(ga_engine* e, const float* in, float* l, float* r, int n) { e->engine.process(in, l, r, n); }
void ga_meters(ga_engine* e, float* out) {
  const Meters m = e->engine.meters();
  out[0] = m.input;
  out[1] = m.outputLeft;
  out[2] = m.outputRight;
  out[3] = m.gateOpen ? 1.f : 0.f;
  out[4] = m.tunerHz;
  out[5] = static_cast<float>(e->engine.latencySamples());
}

const char* ga_params(ga_engine* e) {
  static constexpr const char* kTypes[] = {"bool", "choice", "int", "float"};
  Json list = Json::array();
  for (int i = 0; i < kParamCount; ++i) {
    const auto id = static_cast<ParamId>(i);
    const auto& p = paramInfo(id);
    Json j = Json::object();
    j.set("id", Json(std::string(p.id)));
    j.set("type", Json(kTypes[static_cast<int>(p.type)]));
    j.set("min", Json(static_cast<double>(p.min)));
    j.set("max", Json(static_cast<double>(p.max)));
    j.set("default", Json(static_cast<double>(p.def)));
    j.set("unit", Json(std::string(p.unit)));
    j.set("log", Json(p.scale == ParamScale::Log));
    j.set("preset", Json(p.inPreset));
    if (p.type == ParamType::Choice) {
      Json names = Json::array();
      for (int c = 0; c <= static_cast<int>(p.max); ++c) names.push(Json(std::string(choiceName(id, c))));
      j.set("choices", std::move(names));
    }
    list.push(std::move(j));
  }
  return e->give(list.dump());
}
void ga_set(ga_engine* e, int p, float v) {
  if (p >= 0 && p < kParamCount) e->controller.setParameter(static_cast<ParamId>(p), v);
}
float ga_get(ga_engine* e, int p) {
  return p >= 0 && p < kParamCount ? e->engine.parameter(static_cast<ParamId>(p)) : 0;
}
void ga_get_all(ga_engine* e, float* out) {
  for (int i = 0; i < kParamCount; ++i) out[i] = e->engine.parameter(static_cast<ParamId>(i));
}
void ga_recommended_cab(ga_engine* e) { e->controller.restoreRecommendedCab(); }

const char* ga_preset_load(ga_engine* e, const char* json) {
  Preset p;
  std::string error = Preset::parse(json, p);
  if (error.empty()) e->controller.applyPreset(p);
  return e->give(std::move(error));
}
const char* ga_preset_save(ga_engine* e, const char* name, const char* author) {
  return e->give(e->controller.currentPreset(name, author).dump());
}
const char* ga_missing_ir(ga_engine* e) { return e->give(e->controller.missingIr()); }
void ga_list_clear(ga_engine* e) { e->controller.setPresetList({}); }
const char* ga_list_add(ga_engine* e, const char* json) {
  Preset p;
  std::string error = Preset::parse(json, p);
  if (error.empty()) {
    auto list = e->controller.presetList();
    list.push_back(std::move(p));
    e->controller.setPresetList(std::move(list));
  }
  return e->give(std::move(error));
}
int ga_list_select(ga_engine* e, int i) { return e->controller.selectPreset(i) ? 1 : 0; }
int ga_list_index(ga_engine* e) { return e->controller.presetIndex(); }

void ga_midi(ga_engine* e, int status, int d1, int d2, double t) {
  const uint8_t m[3] = {static_cast<uint8_t>(status), static_cast<uint8_t>(d1), static_cast<uint8_t>(d2)};
  e->controller.midi(m, 3, t);
}
int ga_learn(ga_engine* e, const char* target) {
  if (!*target) {
    e->controller.cancelLearn();
    return 1;
  }
  return e->controller.learn(target) ? 1 : 0;
}
const char* ga_learning(ga_engine* e) { return e->give(e->controller.learning()); }
const char* ga_settings_save(ga_engine* e) { return e->give(e->controller.saveSettings()); }
int ga_settings_load(ga_engine* e, const char* json) { return e->controller.loadSettings(json) ? 1 : 0; }

}  // extern "C"
