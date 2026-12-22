#include "Wav.h"

#include <cmath>
#include <algorithm>
#include <cstring>

namespace guitamp {
namespace {
std::uint32_t le(const std::uint8_t* p, int bytes) {
  std::uint32_t v = 0;
  for (int i = 0; i < bytes; ++i) v |= static_cast<std::uint32_t>(p[i]) << (8 * i);
  return v;
}
}  // namespace

bool readWav(const std::uint8_t* d, std::size_t size, Wav& out) {
  if (size < 12 || std::memcmp(d, "RIFF", 4) != 0 || std::memcmp(d + 8, "WAVE", 4) != 0) return false;
  std::uint32_t format = 0, channels = 0, bits = 0;
  for (std::size_t o = 12; o + 8 <= size;) {
    const std::uint8_t* body = d + o + 8;
    // Alcuni programmi scrivono una lunghezza sbagliata nell'ultimo blocco.
    const std::size_t len = std::min<std::size_t>(le(d + o + 4, 4), size - o - 8);
    if (std::memcmp(d + o, "fmt ", 4) == 0 && len >= 16) {
      format = le(body, 2);
      channels = le(body + 2, 2);
      out.sampleRate = le(body + 4, 4);
      bits = le(body + 14, 2);
      if (format == 0xFFFE && len >= 26) format = le(body + 24, 2);
    } else if (std::memcmp(d + o, "data", 4) == 0) {
      const bool pcm = format == 1 && (bits == 16 || bits == 24 || bits == 32);
      const bool real = format == 3 && (bits == 32 || bits == 64);
      if ((!pcm && !real) || channels == 0 || out.sampleRate < 8000 || out.sampleRate > 768000) return false;
      const std::size_t bytes = bits / 8, frame = bytes * channels, n = len / frame;
      out.samples.resize(n);
      for (std::size_t i = 0; i < n; ++i) {
        const std::uint8_t* p = body + i * frame;
        float v = 0;
        if (pcm) {
          // Portato in cima a 32 bit, il segno va a posto da solo.
          const auto s = static_cast<std::int32_t>(le(p, static_cast<int>(bytes)) << (32 - bits));
          v = static_cast<float>(s / 2147483648.0);
        } else if (bits == 32) {
          std::memcpy(&v, p, 4);
        } else {
          double x;
          std::memcpy(&x, p, 8);
          v = static_cast<float>(x);
        }
        out.samples[i] = std::isfinite(v) ? v : 0.f;
      }
      return n > 0;
    }
    o += 8 + len + (len & 1);
  }
  return false;
}

std::vector<std::uint8_t> writeWav(const std::vector<float>& l, const std::vector<float>& r, int rate) {
  std::vector<std::uint8_t> o;
  const auto put = [&](std::uint32_t v, int n) {
    for (int i = 0; i < n; ++i) o.push_back(static_cast<std::uint8_t>(v >> (8 * i)));
  };
  const auto text = [&](const char* s) { o.insert(o.end(), s, s + 4); };
  const auto data = static_cast<std::uint32_t>(l.size() * 8);
  text("RIFF"), put(36 + data, 4), text("WAVE"), text("fmt "), put(16, 4), put(3, 2), put(2, 2);
  put(static_cast<std::uint32_t>(rate), 4), put(static_cast<std::uint32_t>(rate) * 8, 4), put(8, 2), put(32, 2);
  text("data"), put(data, 4);
  for (std::size_t i = 0; i < l.size(); ++i)
    for (const float v : {l[i], r[i]}) {
      std::uint32_t b;
      std::memcpy(&b, &v, 4);
      put(b, 4);
    }
  return o;
}

}  // namespace guitamp
