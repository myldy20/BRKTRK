#include "brk_bogie/state_v1.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>
#include <vector>

int main(int argc, char** argv) {
  if (argc != 25) return 1;
  std::array<unsigned, 12> counts{};
  for (int i = 1; i < argc; ++i) {
    std::ifstream in(argv[i], std::ios::binary);
    std::vector<std::uint8_t> state((std::istreambuf_iterator<char>(in)), {});
    brk::bogie::Patch patch;
    if (brk::bogie::read_state_v1(patch, state.data(), state.size()) != brk::bogie::StateReadResult::Ok) return 2;
    ++counts.at(static_cast<unsigned>(patch.model));
    std::array<std::uint8_t, brk::bogie::kStateV1Size> roundtrip{};
    if (!brk::bogie::write_state_v1(patch, roundtrip.data(), roundtrip.size()) ||
        !std::equal(state.begin(), state.end(), roundtrip.begin())) return 3;
    brk::bogie::BogieEngine engine;
    if (!engine.prepare(48000, 128)) return 4;
    engine.set_patch(patch);
    engine.note_on(1, 60, 1.0f);
    float peak = 0;
    for (int block = 0; block < 80; ++block) {
      std::array<float, 128> left{}, right{};
      engine.process(left.data(), right.data(), left.size());
      for (float x : left) { if (!std::isfinite(x)) return 5; peak = std::max(peak, std::abs(x)); }
      for (float x : right) if (!std::isfinite(x)) return 5;
    }
    if (peak <= 0.000001f) { std::cerr << "silent preset: " << argv[i] << '\n'; return 6; }
  }
  for (auto count : counts) if (count != 2) return 7;
  std::cout << "BRK_BOGIE_FACTORY_AUDIO=PASS; presets=24; models=12\n";
}
