#pragma once

#include "util/color.h"

#include <pebble.h>

static inline GPoint gpoint_add(const GPoint a, const GPoint b) {
  return GPoint(a.x + b.x, a.y + b.y);
}

static inline GPoint gpoint_polar(int32_t angle, int16_t radius) {
  return GPoint(sin_lookup(angle) * radius / TRIG_MAX_RATIO,
                cos_lookup(angle) * radius / TRIG_MAX_RATIO);
}

static inline bool gbitmap_is_palette_black_and_white(GBitmap *bitmap) {
  if (!bitmap || gbitmap_get_format(bitmap) != GBitmapFormat1BitPalette) {
    return false;
  }
  const GColor8 *palette = gbitmap_get_palette(bitmap);
  return (gcolor8_equal(palette[0], GColor8White) && gcolor8_equal(palette[1], GColor8Black)) ||
         (gcolor8_equal(palette[0], GColor8Black) && gcolor8_equal(palette[1], GColor8White));
}
