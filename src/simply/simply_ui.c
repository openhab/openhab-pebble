#include "simply_ui.h"

#include "simply_msg.h"
#include "simply_res.h"
#include "simply_window_stack.h"

#include "simply.h"

#include "util/color.h"
#include "util/display.h"
#include "util/graphics_text.h"
#include "util/math.h"
#include "util/noop.h"
#include "util/string.h"

#include <pebble.h>

struct __attribute__((__packed__)) SimplyStyle {
  const char *title_font;
  const char *subtitle_font;
  const char *body_font;
  int8_t title_padding;
  int8_t subtitle_padding;
};

enum StyleIndex {
  StyleIndex_ClassicLarge = 0,
  StyleIndex_Small,
  StyleIndexCount,
};

#define StyleIndex_Default StyleIndex_ClassicLarge

static const SimplyStyle STYLES[StyleIndexCount] = {
  [StyleIndex_ClassicLarge] = {
    .title_font = FONT_KEY_GOTHIC_28_BOLD,
    .subtitle_font = FONT_KEY_GOTHIC_28,
    .body_font = FONT_KEY_GOTHIC_24_BOLD,
  },
  [StyleIndex_Small] = {
    .title_font = FONT_KEY_GOTHIC_18_BOLD,
    .title_padding = 2,
    .subtitle_font = FONT_KEY_GOTHIC_18_BOLD,
    .subtitle_padding = 3,
    .body_font = FONT_KEY_GOTHIC_18,
  },
};

typedef struct CardTextPacket CardTextPacket;

struct __attribute__((__packed__)) CardTextPacket {
  Packet packet;
  uint8_t index;
  GColor8 color;
  char text[];
};

typedef struct CardStylePacket CardStylePacket;

struct __attribute__((__packed__)) CardStylePacket {
  Packet packet;
  uint8_t style;
};

static void mark_dirty(SimplyUi *self) {
  if (self->ui_layer.layer) {
    layer_mark_dirty(self->ui_layer.layer);
  }
}

void simply_ui_clear(SimplyUi *self) {
  simply_window_action_bar_clear(&self->window);
  for (int textfield_id = 0; textfield_id < NumUiTextfields; ++textfield_id) {
    simply_ui_set_text(self, textfield_id, NULL);
    simply_ui_set_text_color(self, textfield_id, GColor8Black);
  }
  simply_ui_set_style(self, StyleIndex_Default);
}

void simply_ui_set_style(SimplyUi *self, int style_index) {
  self->ui_layer.style = &STYLES[style_index];
  mark_dirty(self);
}

void simply_ui_set_text(SimplyUi *self, SimplyUiTextfieldId textfield_id, const char *str) {
  SimplyUiTextfield *textfield = &self->ui_layer.textfields[textfield_id];
  char **str_field = &textfield->text;
  strset_truncated(str_field, str);
  mark_dirty(self);
}

void simply_ui_set_text_color(SimplyUi *self, SimplyUiTextfieldId textfield_id, GColor8 color) {
  SimplyUiTextfield *textfield = &self->ui_layer.textfields[textfield_id];
  textfield->color = color;
  mark_dirty(self);
}

ROUND_USAGE static void enable_text_flow_and_paging(SimplyUi *self,
                                                    GTextAttributes *text_attributes,
                                                    const GRect *box) {
  graphics_text_attributes_enable_paging_on_layer(
      text_attributes, (Layer *)self->window.scroll_layer, box, TEXT_FLOW_DEFAULT_INSET);
}

static void layer_update_callback(Layer *layer, GContext *ctx) {
  SimplyUi *self = *(void **)layer_get_data(layer);

  const GTextAlignment text_align =
      PBL_IF_ROUND_ELSE((self->window.use_action_bar ? GTextAlignmentRight : GTextAlignmentCenter),
                        GTextAlignmentLeft);

  GRect window_frame = {
    .size = layer_get_frame(scroll_layer_get_layer(self->window.scroll_layer)).size,
  };
  GRect frame = window_frame;

  const SimplyStyle *style = self->ui_layer.style;
  GFont title_font = fonts_get_system_font(style->title_font);
  GFont subtitle_font = fonts_get_system_font(style->subtitle_font);
  GFont body_font = fonts_get_system_font(style->body_font);

  const int16_t margin_x = 5;
  const int16_t margin_top = 2;
  const int16_t margin_bottom = self->window.is_scrollable ? 10 : margin_top;

  GRect text_frame = frame;
  text_frame.size.w -= 2 * margin_x;
  text_frame.size.h += INT16_MAX / 2;
  GPoint cursor = { margin_x, margin_top };

  if (self->window.use_action_bar) {
    text_frame.size.w -= ACTION_BAR_WIDTH + PBL_IF_ROUND_ELSE(TEXT_FLOW_DEFAULT_INSET, 0);
    window_frame.size.w -= ACTION_BAR_WIDTH;
  }

  graphics_context_set_text_color(ctx, GColorBlack);

  const SimplyUiTextfield *title = &self->ui_layer.textfields[UiTitle];
  const SimplyUiTextfield *subtitle = &self->ui_layer.textfields[UiSubtitle];
  const SimplyUiTextfield *body = &self->ui_layer.textfields[UiBody];

  GTextAttributes *title_attributes = graphics_text_attributes_create();
  GTextAttributes *subtitle_attributes = graphics_text_attributes_create();
  GTextAttributes *body_attributes = graphics_text_attributes_create();

  bool has_title = is_string(title->text);
  bool has_subtitle = is_string(subtitle->text);
  bool has_body = is_string(body->text);

  GSize title_size, subtitle_size;
  GPoint title_pos, subtitle_pos;
  GRect body_rect;

  if (has_title) {
    GRect title_frame = { cursor, text_frame.size };
    PBL_IF_ROUND_ELSE(
        enable_text_flow_and_paging(self, title_attributes, &title_frame), NOOP);
    title_size = graphics_text_layout_get_content_size_with_attributes(
        title->text, title_font, title_frame, GTextOverflowModeWordWrap, text_align,
        title_attributes);
    title_size.w = title_frame.size.w;
    title_pos = title_frame.origin;
    cursor.y = title_frame.origin.y + title_size.h + style->title_padding;
  }

  if (has_subtitle) {
    GRect subtitle_frame = { cursor, text_frame.size };
    PBL_IF_ROUND_ELSE(
        enable_text_flow_and_paging(self, subtitle_attributes, &subtitle_frame), NOOP);
    subtitle_size = graphics_text_layout_get_content_size_with_attributes(
        subtitle->text, subtitle_font, subtitle_frame, GTextOverflowModeWordWrap, text_align,
        subtitle_attributes);
    subtitle_size.w = subtitle_frame.size.w;
    subtitle_pos = subtitle_frame.origin;
    cursor.y = subtitle_frame.origin.y + subtitle_size.h + style->subtitle_padding;
  }

  if (has_body) {
    body_rect = (GRect) { cursor, (self->window.is_scrollable ? text_frame.size : frame.size) };
    body_rect.origin = cursor;
    body_rect.size.w = text_frame.size.w;
    body_rect.size.h -= cursor.y + margin_bottom;
    PBL_IF_ROUND_ELSE(
        enable_text_flow_and_paging(self, body_attributes, &body_rect), NOOP);
    GSize body_size = graphics_text_layout_get_content_size_with_attributes(
        body->text, body_font, body_rect, GTextOverflowModeWordWrap, text_align, body_attributes);
    body_size.w = body_rect.size.w;
    cursor.y = body_rect.origin.y + body_size.h;
    if (self->window.is_scrollable) {
      body_rect.size = body_size;
      const int new_height = cursor.y + margin_bottom;
      frame.size.h = MAX(window_frame.size.h, new_height);
      const GSize content_size = scroll_layer_get_content_size(self->window.scroll_layer);
      if (!gsize_equal(&frame.size, &content_size)) {
        layer_set_frame(layer, frame);
        scroll_layer_set_content_size(self->window.scroll_layer, frame.size);
      }
    } else if (body_size.h > body_rect.size.h) {
      body_font = fonts_get_system_font(FONT_KEY_GOTHIC_18);
    }
    // For rendering text descenders
    body_rect.size.h += margin_bottom;
  }

  graphics_context_set_fill_color(ctx, gcolor8_get_or(self->window.background_color, GColorWhite));
  graphics_fill_rect(ctx, frame, 0, GCornerNone);

  if (has_title) {
    graphics_context_set_text_color(ctx, gcolor8_get_or(title->color, GColorBlack));
    graphics_draw_text(ctx, title->text, title_font, (GRect) { title_pos, title_size },
                       GTextOverflowModeWordWrap, text_align, title_attributes);
  }

  if (has_subtitle) {
    graphics_context_set_text_color(ctx, gcolor8_get_or(subtitle->color, GColorBlack));
    graphics_draw_text(ctx, subtitle->text, subtitle_font, (GRect) { subtitle_pos, subtitle_size },
                       GTextOverflowModeWordWrap, text_align, subtitle_attributes);
  }

  if (has_body) {
    graphics_context_set_text_color(ctx, gcolor8_get_or(body->color, GColorBlack));
    graphics_draw_text(ctx, body->text, body_font, body_rect,
                       GTextOverflowModeTrailingEllipsis, text_align, body_attributes);
  }

  graphics_text_attributes_destroy(title_attributes);
  graphics_text_attributes_destroy(subtitle_attributes);
  graphics_text_attributes_destroy(body_attributes);
}

static void show_welcome_text(SimplyUi *self) {
  if (simply_msg_has_communicated()) {
    return;
  }

  simply_msg_show_disconnected(self->window.simply->msg);
}

static void window_load(Window *window) {
  SimplyUi * const self = window_get_user_data(window);

  simply_window_load(&self->window);

  Layer * const window_layer = window_get_root_layer(window);
  const GRect frame = { .size = layer_get_frame(window_layer).size };

  Layer * const layer = layer_create_with_data(frame, sizeof(void *));
  self->ui_layer.layer = layer;
  *(void**) layer_get_data(layer) = self;
  layer_set_update_proc(layer, layer_update_callback);
  scroll_layer_add_child(self->window.scroll_layer, layer);
  self->window.use_scroll_layer = true;

  simply_ui_set_style(self, StyleIndex_Default);
}

static void window_appear(Window *window) {
  SimplyUi *self = window_get_user_data(window);
  simply_window_appear(&self->window);
}

static void window_disappear(Window *window) {
  SimplyUi *self = window_get_user_data(window);
  if (simply_window_disappear(&self->window)) {
    simply_res_clear(self->window.simply->res);
  }
}

static void window_unload(Window *window) {
  SimplyUi *self = window_get_user_data(window);

  layer_destroy(self->ui_layer.layer);
  self->window.layer = self->ui_layer.layer = NULL;

  simply_window_unload(&self->window);
}

static void handle_card_clear_packet(Simply *simply, Packet *data) {
  simply_ui_clear(simply->ui);
}

static void handle_card_text_packet(Simply *simply, Packet *data) {
  CardTextPacket *packet = (CardTextPacket*) data;
  SimplyUiTextfieldId textfield_id = packet->index;
  if (textfield_id >= NumUiTextfields) {
    return;
  }
  simply_ui_set_text(simply->ui, textfield_id, packet->text);
  if (!gcolor8_equal(packet->color, GColor8ClearWhite)) {
    simply_ui_set_text_color(simply->ui, textfield_id, packet->color);
  }
}

static void handle_card_style_packet(Simply *simply, Packet *data) {
  CardStylePacket *packet = (CardStylePacket*) data;
  simply_ui_set_style(simply->ui, packet->style);
}

bool simply_ui_handle_packet(Simply *simply, Packet *packet) {
  switch (packet->type) {
    case CommandCardClear:
      handle_card_clear_packet(simply, packet);
      return true;
    case CommandCardText:
      handle_card_text_packet(simply, packet);
      return true;
    case CommandCardStyle:
      handle_card_style_packet(simply, packet);
      return true;
  }
  return false;
}

SimplyUi *simply_ui_create(Simply *simply) {
  SimplyUi *self = malloc(sizeof(*self));
  *self = (SimplyUi) { .window.layer = NULL };

  static const WindowHandlers s_window_handlers = {
    .load = window_load,
    .appear = window_appear,
    .disappear = window_disappear,
    .unload = window_unload,
  };
  self->window.window_handlers = &s_window_handlers;

  simply_window_init(&self->window, simply);
  simply_window_set_background_color(&self->window, GColor8White);

  app_timer_register(10000, (AppTimerCallback) show_welcome_text, self);

  return self;
}

void simply_ui_destroy(SimplyUi *self) {
  if (!self) {
    return;
  }

  simply_ui_clear(self);

  simply_window_deinit(&self->window);

  free(self);
}
