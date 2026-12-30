package com.rabbi.lite;

import android.content.Intent;
import android.telecom.*;

public class Calls extends InCallService {
  static Calls self;
  static Call call;
  boolean loud;

  @Override public void onCallAdded(Call c) {
    self = this;
    call = c;
    Tg.start(this);
    startActivity(new Intent(this, CallActivity.class)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
  }

  void speaker() {
    loud = !loud;
    setAudioRoute(loud ? CallAudioState.ROUTE_SPEAKER : CallAudioState.ROUTE_WIRED_OR_EARPIECE);
  }
}
