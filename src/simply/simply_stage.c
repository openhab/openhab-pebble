#include "simply_stage.h"

#include "simply_window.h"
#include "simply_res.h"
#include "simply_msg.h"
#include "simply_window_stack.h"

#include "simply.h"

#include "util/color.h"
#include "util/memory.h"
#include "util/string.h"

#include <pebble.h>

typedef Packet StageClearPacket;

typedef struct ElementInsertPacket ElementInsertPacket;

struct __attribute__((__packed__)) ElementInsertPacket {
  Packet packet;
  uint32_t id;
  uint16_t index;
};

typedef struct ElementFramePacket ElementFramePacket;

struct __attribute__((__packed__)) ElementFramePacket {
  Packet packet;
  uint32_t id;
  GRect frame;
};

typedef struct ElementTextPacket ElementTextPacket;

struct __attribute__((__packed__)) ElementTextPacket {
  Packet packet;
  uint32_t id;
  char text[];
};

typedef struct ElementTextStylePacket ElementTextStylePacket;

struct __attribute__((__packed__)) ElementTextStylePacket {
  Packet packet;
  uint32_t id;
  GColor8 color;
  GTextOverflowMode overflow_mode:8;
  GTextAlignment alignment:8;
  char system_font[];
};

static bool id_filter(List1Node *node, void *data) {
  return (((SimplyElement*) node)->id == (uint32_t)(uintptr_t) data);
}

static SimplyElement *get_element(SimplyStage *self, uint32_t id) {
  return (SimplyElement*) list1_find(self->stage_layer.elements, id_filter, (void*)(uintptr_t) id);
}

static void destroy_element(SimplyStage *self, SimplyElement *element) {
  list1_remove(&self->stage_layer.elements, &element->node);
  free(element->text);
  free(element);
}

static void simply_stage_clear(SimplyStage *self) {
  simply_window_action_bar_clear(&self->window);

  while (self->stage_layer.elements) {
    destroy_element(self, (SimplyElement*) self->stage_layer.elements);
  }
}

static void element_draw(GContext *ctx, SimplyElement *element) {
  if (element->text_color.a && is_string(element->text)) {
    GFont font = element->font ? element->font : fonts_get_system_font(FONT_KEY_GOTHIC_14);
    graphics_context_set_text_color(ctx, gcolor8_get(element->text_color));
    graphics_draw_text(ctx, element->text, font, element->frame, element->overflow_mode,
                       element->alignment, NULL);
  }
}

static void layer_update_callback(Layer *layer, GContext *ctx) {
  SimplyStage *self = *(void**) layer_get_data(layer);

  GRect frame = layer_get_frame(layer);
  frame.origin = scroll_layer_get_content_offset(self->window.scroll_layer);
  frame.origin.x = -frame.origin.x;
  frame.origin.y = -frame.origin.y;

  graphics_context_set_fill_color(ctx, gcolor8_get(self->window.background_color));
  graphics_fill_rect(ctx, frame, 0, GCornerNone);

  SimplyElement *element = (SimplyElement*) self->stage_layer.elements;
  while (element) {
    int16_t max_y = element->frame.origin.y + element->frame.size.h;
    if (max_y > frame.size.h) {
      frame.size.h = max_y;
    }
    element_draw(ctx, element);
    element = (SimplyElement*) element->node.next;
  }

  if (self->window.is_scrollable) {
    frame.origin = GPointZero;
    layer_set_frame(layer, frame);
    const GSize content_size = scroll_layer_get_content_size(self->window.scroll_layer);
    if (!gsize_equal(&frame.size, &content_size)) {
      scroll_layer_set_content_size(self->window.scroll_layer, frame.size);
    }
  }
}

static SimplyElement *create_element(SimplyStage *self, uint32_t id) {
  SimplyElement *element = NULL;
  while (!(element = malloc0(sizeof(*element)))) {
    if (!simply_res_evict_image(self->window.simply->res)) {
      return NULL;
    }
  }
  element->id = id;
  return element;
}

static void window_load(Window *window) {
  SimplyStage * const self = window_get_user_data(window);

  simply_window_load(&self->window);

  // Stage does not yet support text flow
  scroll_layer_set_paging(self->window.scroll_layer, false);

  Layer * const window_layer = window_get_root_layer(window);
  const GRect frame = { .size = layer_get_frame(window_layer).size };

  Layer * const layer = layer_create_with_data(frame, sizeof(void *));
  self->stage_layer.layer = layer;
  *(void**) layer_get_data(layer) = self;
  layer_set_update_proc(layer, layer_update_callback);
  scroll_layer_add_child(self->window.scroll_layer, layer);
  self->window.use_scroll_layer = true;
}

static void window_appear(Window *window) {
  SimplyStage *self = window_get_user_data(window);
  simply_window_appear(&self->window);
}

static void window_disappear(Window *window) {
  SimplyStage *self = window_get_user_data(window);
  if (simply_window_disappear(&self->window)) {
    simply_res_clear(self->window.simply->res);
    simply_stage_clear(self);
  }
}

static void window_unload(Window *window) {
  SimplyStage *self = window_get_user_data(window);

  layer_destroy(self->stage_layer.layer);
  self->window.layer = self->stage_layer.layer = NULL;

  simply_window_unload(&self->window);
}

static void simply_stage_update(SimplyStage *self) {
  if (self->stage_layer.layer) {
    layer_mark_dirty(self->stage_layer.layer);
  }
}

static void handle_stage_clear_packet(Simply *simply, Packet *data) {
  simply_stage_clear(simply->stage);
}

static void handle_element_insert_packet(Simply *simply, Packet *data) {
  ElementInsertPacket *packet = (ElementInsertPacket*) data;
  SimplyStage *self = simply->stage;
  SimplyElement *element = get_element(self, packet->id);
  if (element) {
    list1_remove(&self->stage_layer.elements, &element->node);
  } else {
    element = create_element(self, packet->id);
  }
  if (!element) {
    return;
  }
  list1_insert(&self->stage_layer.elements, packet->index, &element->node);
  simply_stage_update(self);
}

static void handle_element_frame_packet(Simply *simply, Packet *data) {
  ElementFramePacket *packet = (ElementFramePacket*) data;
  SimplyElement *element = get_element(simply->stage, packet->id);
  if (!element) {
    return;
  }
  element->frame = packet->frame;
  simply_stage_update(simply->stage);
}

static void handle_element_text_packet(Simply *simply, Packet *data) {
  ElementTextPacket *packet = (ElementTextPacket*) data;
  SimplyElement *element = get_element(simply->stage, packet->id);
  if (!element) {
    return;
  }
  strset(&element->text, packet->text);
  simply_stage_update(simply->stage);
}

static void handle_element_text_style_packet(Simply *simply, Packet *data) {
  ElementTextStylePacket *packet = (ElementTextStylePacket*) data;
  SimplyElement *element = get_element(simply->stage, packet->id);
  if (!element) {
    return;
  }
  element->text_color = packet->color;
  element->overflow_mode = packet->overflow_mode;
  element->alignment = packet->alignment;
  if (packet->system_font[0]) {
    element->font = fonts_get_system_font(packet->system_font);
  }
  simply_stage_update(simply->stage);
}

bool simply_stage_handle_packet(Simply *simply, Packet *packet) {
  switch (packet->type) {
    case CommandStageClear:
      handle_stage_clear_packet(simply, packet);
      return true;
    case CommandElementInsert:
      handle_element_insert_packet(simply, packet);
      return true;
    case CommandElementFrame:
      handle_element_frame_packet(simply, packet);
      return true;
    case CommandElementText:
      handle_element_text_packet(simply, packet);
      return true;
    case CommandElementTextStyle:
      handle_element_text_style_packet(simply, packet);
      return true;
  }
  return false;
}

SimplyStage *simply_stage_create(Simply *simply) {
  SimplyStage *self = malloc(sizeof(*self));
  *self = (SimplyStage) { .window.simply = simply };

  static const WindowHandlers s_window_handlers = {
    .load = window_load,
    .appear = window_appear,
    .disappear = window_disappear,
    .unload = window_unload,
  };
  self->window.window_handlers = &s_window_handlers;

  simply_window_init(&self->window, simply);
  simply_window_set_background_color(&self->window, GColor8Black);

  return self;
}

void simply_stage_destroy(SimplyStage *self) {
  if (!self) {
    return;
  }

  simply_window_deinit(&self->window);

  free(self);
}
