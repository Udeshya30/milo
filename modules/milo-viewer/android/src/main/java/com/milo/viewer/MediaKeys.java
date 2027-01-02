package com.milo.viewer;

import android.content.Context;
import android.media.AudioManager;
import android.media.AudioAttributes;
import android.media.AudioPlaybackConfiguration;
import android.os.Build;
import android.view.KeyEvent;

final class MediaKeys {
  private final AudioManager audio;

  MediaKeys(Context context) {
    audio = context.getSystemService(AudioManager.class);
  }

  boolean active() {
    return active(audio);
  }

  static boolean mediaUsage(int usage, int content) {
    return (usage == AudioAttributes.USAGE_MEDIA || usage == AudioAttributes.USAGE_UNKNOWN)
        && content != AudioAttributes.CONTENT_TYPE_SONIFICATION;
  }

  static boolean active(AudioManager manager) {
    if (!manager.isMusicActive()) return false;
    if (Build.VERSION.SDK_INT < 26) return true;
    // isMusicActive alone can include UI feedback and a draining mixer.
    for (AudioPlaybackConfiguration player : manager.getActivePlaybackConfigurations()) {
      AudioAttributes attrs = player.getAudioAttributes();
      if (mediaUsage(attrs.getUsage(), attrs.getContentType())) return true;
    }
    return false;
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
