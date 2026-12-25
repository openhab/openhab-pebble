#pragma once

typedef struct Simply Simply;

struct Simply {
  struct SimplyVoice *voice;
  struct SimplyRes *res;
  struct SimplyMsg *msg;
  struct SimplyWindowStack *window_stack;
  struct SimplySplash *splash;
  union {
    struct {
      struct SimplyStage *stage;
      struct SimplyMenu *menu;
      struct SimplyUi *ui;
    };
    struct SimplyWindow *windows[0];
  };
};

Simply *simply_init();
void simply_deinit(Simply *);
