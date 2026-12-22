// JSON essenziale: preset, impostazioni e file .nam. I numeri si leggono e si scrivono
// sempre con il punto, qualunque sia la lingua del sistema.
#pragma once
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace guitamp {

class Json {
public:
  enum class Type { Null, Bool, Number, String, Array, Object };
  using Member = std::pair<std::string, Json>;

  Json() = default;
  Json(bool b) : type_(Type::Bool), num_(b ? 1 : 0) {}
  Json(double n) : type_(Type::Number), num_(n) {}
  Json(std::string s) : type_(Type::String), str_(std::move(s)) {}
  Json(const char* s) : Json(std::string(s)) {}
  static Json array() { return Json(Type::Array); }
  static Json object() { return Json(Type::Object); }

  // Restituisce false se il testo non è valido.
  static bool parse(std::string_view text, Json& out);
  std::string dump() const;

  Type type() const { return type_; }
  bool isNumber() const { return type_ == Type::Number; }
  bool isString() const { return type_ == Type::String; }
  bool isBool() const { return type_ == Type::Bool; }
  bool isObject() const { return type_ == Type::Object; }
  bool isArray() const { return type_ == Type::Array; }

  double number(double fallback = 0) const { return isNumber() ? num_ : fallback; }
  bool boolean(bool fallback = false) const { return isBool() ? num_ != 0 : fallback; }
  const std::string& string() const { return str_; }

  const std::vector<Json>& items() const { return arr_; }
  const std::vector<Member>& members() const { return obj_; }
  void push(Json v) { arr_.push_back(std::move(v)); }
  const Json* find(std::string_view key) const;
  // Valore nullo se la chiave manca.
  const Json& operator[](std::string_view key) const;
  void set(std::string_view key, Json value);

private:
  explicit Json(Type t) : type_(t) {}
  void write(std::string& out, int indent) const;

  Type type_ = Type::Null;
  double num_ = 0;
  std::string str_;
  std::vector<Json> arr_;
  std::vector<Member> obj_;
};

}  // namespace guitamp
