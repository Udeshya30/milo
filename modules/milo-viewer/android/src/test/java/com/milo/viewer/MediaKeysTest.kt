package com.milo.viewer

import android.media.AudioAttributes.*
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MediaKeysTest {
  @Test fun ignoreTouchSoundsAndNotifications() {
    assertFalse(MediaKeys.mediaUsage(USAGE_ASSISTANCE_SONIFICATION, CONTENT_TYPE_UNKNOWN))
    assertFalse(MediaKeys.mediaUsage(USAGE_MEDIA, CONTENT_TYPE_SONIFICATION))
    assertFalse(MediaKeys.mediaUsage(USAGE_NOTIFICATION, CONTENT_TYPE_MUSIC))
    assertTrue(MediaKeys.mediaUsage(USAGE_MEDIA, CONTENT_TYPE_MUSIC))
    assertTrue(MediaKeys.mediaUsage(USAGE_MEDIA, CONTENT_TYPE_UNKNOWN))
  }
}
