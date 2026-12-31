package com.milo.viewer;

import android.content.Context;
import android.media.AudioManager;
import android.view.KeyEvent;

final class MediaKeys {
  private final AudioManager audio;

  MediaKeys(Context context) {
    audio = context.getSystemService(AudioManager.class);
  }

  boolean active() {
    return audio.isMusicActive();
  }

  void press(String action) {
    final int key;
    switch (action) {
      case "previous": key = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
      case "toggle": key = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; break;
      case "next": key = KeyEvent.KEYCODE_MEDIA_NEXT; break;
      default: throw new IllegalArgumentException("Unsupported media action");
    }
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, key));
    audio.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, key));
  }
}
