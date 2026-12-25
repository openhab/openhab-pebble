#pragma once

#include "simply.h"

#include "util/color.h"
#include "util/list1.h"

#include <pebble.h>

typedef struct SimplyRes SimplyRes;

struct SimplyRes {
  List1Node *images;
  uint32_t num_bundled_res;
};

typedef struct SimplyImage SimplyImage;

struct SimplyImage {
  List1Node node;
  uint32_t id;
  GBitmap *bitmap;
  GColor8 *palette;
  bool is_palette_black_and_white:1;
};

SimplyRes *simply_res_create();
void simply_res_destroy(SimplyRes *self);
void simply_res_clear(SimplyRes *self);

SimplyImage *simply_res_get_image(SimplyRes *self, uint32_t id);
bool simply_res_evict_image(SimplyRes *self);
