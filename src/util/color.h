#pragma once

#include <pebble.h>

#define GColor8White (GColor8){.argb=GColorWhiteARGB8}
#define GColor8Black (GColor8){.argb=GColorBlackARGB8}
#define GColor8ClearWhite (GColor8){.argb=0x3F}

static inline GColor gcolor8_get(GColor8 color) {
  return color;
}

static inline GColor gcolor8_get_or(GColor8 color, GColor8 fallback) {
  return color;
}

static inline bool gcolor8_equal(GColor8 color, GColor8 other) {
  return (color.argb == other.argb);
}
