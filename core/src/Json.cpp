#include "Json.h"

#include <cmath>
#include <cstdint>
#include <cstdio>

namespace guitamp {
namespace {

class Parser {
public:
  explicit Parser(std::string_view s) : s_(s) {}

  bool document(Json& out) {
    if (!value(out, 0)) return false;
    space();
    return i_ == s_.size();
  }

private:
  static constexpr int kMaxDepth = 64;

  void space() {
    while (i_ < s_.size() && (s_[i_] == ' ' || s_[i_] == '\n' || s_[i_] == '\r' || s_[i_] == '\t')) ++i_;
  }
  bool eat(char c) {
    space();
    if (i_ >= s_.size() || s_[i_] != c) return false;
    ++i_;
    return true;
  }
  bool word(std::string_view w) {
    if (s_.substr(i_, w.size()) != w) return false;
    i_ += w.size();
    return true;
  }

  bool value(Json& out, int depth) {
    space();
    if (depth > kMaxDepth || i_ >= s_.size()) return false;
    const char c = s_[i_];
    if (c == '{') {
      ++i_;
      out = Json::object();
      if (eat('}')) return true;
      do {
        std::string key;
        Json v;
        space();
        if (!string(key) || !eat(':') || !value(v, depth + 1)) return false;
        out.set(key, std::move(v));
      } while (eat(','));
      return eat('}');
    }
    if (c == '[') {
      ++i_;
      out = Json::array();
      if (eat(']')) return true;
      do {
        Json v;
        if (!value(v, depth + 1)) return false;
        out.push(std::move(v));
      } while (eat(','));
      return eat(']');
    }
    if (c == '"') {
      std::string s;
      if (!string(s)) return false;
      out = Json(std::move(s));
      return true;
    }
    if (word("true")) return out = Json(true), true;
    if (word("false")) return out = Json(false), true;
    if (word("null")) return out = Json(), true;
    return number(out);
  }

  bool digit() const { return i_ < s_.size() && s_[i_] >= '0' && s_[i_] <= '9'; }

  bool number(Json& out) {
    const bool neg = i_ < s_.size() && s_[i_] == '-';
    if (neg) ++i_;
    if (!digit()) return false;
    std::uint64_t mantissa = 0;
    int exponent = 0;
    const auto take = [&](bool fraction) {
      const int d = s_[i_++] - '0';
      if (mantissa < 100000000000000000ull) {
        mantissa = mantissa * 10 + static_cast<std::uint64_t>(d);
        if (fraction) --exponent;
      } else if (!fraction) {
        ++exponent;
      }
    };
    while (digit()) take(false);
    if (i_ < s_.size() && s_[i_] == '.') {
      ++i_;
      if (!digit()) return false;
      while (digit()) take(true);
    }
    if (i_ < s_.size() && (s_[i_] == 'e' || s_[i_] == 'E')) {
      ++i_;
      const bool minus = i_ < s_.size() && s_[i_] == '-';
      if (minus || (i_ < s_.size() && s_[i_] == '+')) ++i_;
      if (!digit()) return false;
      int e = 0;
      while (digit()) {
        const int d = s_[i_++] - '0';
        if (e < 10000) e = e * 10 + d;
      }
      exponent += minus ? -e : e;
    }
    double v = static_cast<double>(mantissa);
    // Dividere per una potenza esatta è più preciso che moltiplicare per il suo inverso.
    v = exponent < 0 ? (exponent < -300 ? 0 : v / std::pow(10.0, -exponent)) : v * std::pow(10.0, exponent);
    if (!std::isfinite(v)) return false;
    out = Json(neg ? -v : v);
    return true;
  }

  bool hex4(unsigned& v) {
    if (i_ + 4 > s_.size()) return false;
    v = 0;
    for (int k = 0; k < 4; ++k) {
      const char c = s_[i_++];
      const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
      if (d < 0) return false;
      v = v * 16 + static_cast<unsigned>(d);
    }
    return true;
  }

  static void utf8(std::string& out, unsigned c) {
    const auto put = [&](unsigned b) { out.push_back(static_cast<char>(b)); };
    if (c < 0x80) return put(c);
    if (c < 0x800) return put(0xC0 | c >> 6), put(0x80 | (c & 63));
    if (c < 0x10000) return put(0xE0 | c >> 12), put(0x80 | (c >> 6 & 63)), put(0x80 | (c & 63));
    put(0xF0 | c >> 18), put(0x80 | (c >> 12 & 63)), put(0x80 | (c >> 6 & 63)), put(0x80 | (c & 63));
  }

  bool string(std::string& out) {
    if (i_ >= s_.size() || s_[i_] != '"') return false;
    ++i_;
    while (i_ < s_.size()) {
      const char c = s_[i_++];
      if (c == '"') return true;
      if (c != '\\') {
        out.push_back(c);
        continue;
      }
      if (i_ >= s_.size()) return false;
      const char e = s_[i_++];
      switch (e) {
        case 'n': out.push_back('\n'); break;
        case 't': out.push_back('\t'); break;
        case 'r': out.push_back('\r'); break;
        case 'b': out.push_back('\b'); break;
        case 'f': out.push_back('\f'); break;
        case '"': case '\\': case '/': out.push_back(e); break;
        case 'u': {
          unsigned a = 0, b = 0;
          if (!hex4(a)) return false;
          if (a >= 0xD800 && a < 0xDC00) {
            if (!word("\\u") || !hex4(b) || b < 0xDC00 || b > 0xDFFF) return false;
            a = 0x10000 + ((a - 0xD800) << 10) + (b - 0xDC00);
          }
          utf8(out, a);
          break;
        }
        default: return false;
      }
    }
    return false;
  }

  std::string_view s_;
  size_t i_ = 0;
};

void writeString(std::string& out, const std::string& s) {
  out.push_back('"');
  for (const char c : s) {
    if (c == '"' || c == '\\') {
      out.push_back('\\');
      out.push_back(c);
    } else if (static_cast<unsigned char>(c) < 0x20) {
      char b[8];
      std::snprintf(b, sizeof b, "\\u%04x", static_cast<unsigned>(static_cast<unsigned char>(c)));
      out += b;
    } else {
      out.push_back(c);
    }
  }
  out.push_back('"');
}

void writeNumber(std::string& out, double v) {
  if (!std::isfinite(v)) v = 0;
  char b[40];
  // La forma più corta che, riletta, dà lo stesso valore a precisione singola: è quella dei
  // parametri. I numeri più precisi si scrivono per intero.
  const bool single = static_cast<double>(static_cast<float>(v)) == v;
  for (int p = 1; p <= 17; ++p) {
    std::snprintf(b, sizeof b, "%.*g", p, v);
    for (char* c = b; *c; ++c)
      if (*c == ',') *c = '.';
    Json back;
    if (!Json::parse(b, back)) continue;
    if (single ? static_cast<float>(back.number()) == static_cast<float>(v) : back.number() == v) break;
  }
  out += b;
}

}  // namespace

bool Json::parse(std::string_view text, Json& out) { return Parser(text).document(out); }

const Json* Json::find(std::string_view key) const {
  for (const auto& m : obj_)
    if (m.first == key) return &m.second;
  return nullptr;
}

const Json& Json::operator[](std::string_view key) const {
  static const Json none;
  const Json* v = find(key);
  return v ? *v : none;
}

void Json::set(std::string_view key, Json value) {
  for (auto& m : obj_)
    if (m.first == key) {
      m.second = std::move(value);
      return;
    }
  obj_.emplace_back(std::string(key), std::move(value));
}

std::string Json::dump() const {
  std::string out;
  write(out, 0);
  out.push_back('\n');
  return out;
}

void Json::write(std::string& out, int indent) const {
  const auto line = [&](int n) {
    out.push_back('\n');
    out.append(static_cast<size_t>(n) * 2, ' ');
  };
  switch (type_) {
    case Type::Null: out += "null"; break;
    case Type::Bool: out += num_ != 0 ? "true" : "false"; break;
    case Type::Number: writeNumber(out, num_); break;
    case Type::String: writeString(out, str_); break;
    case Type::Array:
      out.push_back('[');
      for (size_t i = 0; i < arr_.size(); ++i) {
        if (i) out.push_back(',');
        line(indent + 1);
        arr_[i].write(out, indent + 1);
      }
      if (!arr_.empty()) line(indent);
      out.push_back(']');
      break;
    case Type::Object:
      out.push_back('{');
      for (size_t i = 0; i < obj_.size(); ++i) {
        if (i) out.push_back(',');
        line(indent + 1);
        writeString(out, obj_[i].first);
        out += ": ";
        obj_[i].second.write(out, indent + 1);
      }
      if (!obj_.empty()) line(indent);
      out.push_back('}');
      break;
  }
}

}  // namespace guitamp
