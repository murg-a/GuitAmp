#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace guitamp {
// Impronta SHA-256 in esadecimale: riconosce le IR dell'utente nei preset.
std::string sha256(const std::uint8_t* data, std::size_t size);
}
