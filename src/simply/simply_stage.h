#pragma once

#include "simply_window.h"

#include "simply_msg.h"

#include "simply.h"

#include "util/list1.h"
#include "util/color.h"

#include <pebble.h>

typedef struct SimplyStageLayer SimplyStageLayer;

typedef struct SimplyStage SimplyStage;

struct SimplyStageLayer {
  Layer *layer;
  List1Node *elements;
};

struct SimplyStage {
  SimplyWindow window;
  SimplyStageLayer stage_layer;
};

typedef struct SimplyElement SimplyElement;

//! A text within a window
struct SimplyElement {
  List1Node node;
  uint32_t id;
  GRect frame;
  char *text;
  GFont font;
  GColor8 text_color;
  GTextOverflowMode overflow_mode:2;
  GTextAlignment alignment:2;
};

SimplyStage *simply_stage_create(Simply *simply);
void simply_stage_destroy(SimplyStage *self);

bool simply_stage_handle_packet(Simply *simply, Packet *packet);
