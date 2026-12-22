#include "guitamp/Preset.h"

#include "Json.h"

namespace guitamp {

Preset::Preset() : values{} {
  for (int i = 0; i < kParamCount; ++i) values[static_cast<size_t>(i)] = paramInfo(static_cast<ParamId>(i)).def;
}

std::string Preset::parse(std::string_view text, Preset& out) {
  Json root;
  if (!Json::parse(text, root) || !root.isObject()) return "il file non è un JSON valido";
  if (root["format"].string() != "guitamp-preset") return "il file non è un preset di GuitAmp";
  const double version = root["version"].number();
  if (version < 1) return "manca la versione del formato";
  if (version > kVersion) return "il preset è stato creato con una versione più recente di GuitAmp";

  Preset p;
  p.name = root["name"].string();
  p.author = root["author"].string();
  for (const auto& [key, v] : root["params"].members()) {
    const ParamId id = findParam(key);
    if (id == ParamId::Count) {
      p.unknown.emplace_back(key, v.dump());
      continue;
    }
    const auto& info = paramInfo(id);
    if (!info.inPreset) continue;
    // Un valore del tipo sbagliato lascia quello predefinito.
    if (info.type == ParamType::Choice) {
      const int c = choiceValue(id, v.string());
      if (c >= 0) p.set(id, static_cast<float>(c));
    } else if (info.type == ParamType::Bool) {
      if (v.isBool()) p.set(id, v.boolean() ? 1.f : 0.f);
    } else if (v.isNumber()) {
      p.set(id, static_cast<float>(v.number()));
    }
  }
  p.irName = root["files"]["ir"]["name"].string();
  p.irSha256 = root["files"]["ir"]["sha256"].string();
  out = std::move(p);
  return {};
}

std::string Preset::dump() const {
  Json params = Json::object();
  for (int i = 0; i < kParamCount; ++i) {
    const auto id = static_cast<ParamId>(i);
    const auto& info = paramInfo(id);
    if (!info.inPreset) continue;
    const float v = value(id);
    if (info.type == ParamType::Bool) params.set(info.id, Json(v >= 0.5f));
    else if (info.type == ParamType::Choice) params.set(info.id, Json(std::string(choiceName(id, static_cast<int>(v)))));
    else params.set(info.id, Json(static_cast<double>(v)));
  }
  for (const auto& [key, raw] : unknown) {
    Json v;
    if (Json::parse(raw, v)) params.set(key, std::move(v));
  }
  Json files = Json::object();
  if (value(ParamId::CabModel) == static_cast<float>(Cab::User) && !irSha256.empty()) {
    Json ir = Json::object();
    ir.set("name", Json(irName));
    ir.set("sha256", Json(irSha256));
    files.set("ir", std::move(ir));
  }
  Json root = Json::object();
  root.set("format", Json("guitamp-preset"));
  root.set("version", Json(static_cast<double>(kVersion)));
  root.set("name", Json(name));
  root.set("author", Json(author));
  root.set("params", std::move(params));
  root.set("files", std::move(files));
  return root.dump();
}

}  // namespace guitamp
