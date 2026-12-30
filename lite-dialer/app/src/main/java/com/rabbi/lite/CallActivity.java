package com.rabbi.lite;

import android.app.*;
import android.net.Uri;
import android.os.Bundle;
import android.telecom.*;
import android.view.Gravity;
import android.widget.*;
import java.util.ArrayList;

public class CallActivity extends Activity {
  Call call;
  TextView name, sub;
  final Call.Callback cb = new Call.Callback() {
    @Override public void onStateChanged(Call c, int s) { onCall(s); }
  };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    call = Calls.call;
    if (call == null) { finish(); return; }
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(1);
    root.setGravity(Gravity.CENTER);
    root.setPadding(48, 48, 48, 48);
    name = MainActivity.text(root, 32);
    sub = MainActivity.text(root, 18);
    LinearLayout row = new LinearLayout(this);
    root.addView(row);
    MainActivity.button(row, "Answer", v -> call.answer(0));
    MainActivity.button(row, "End", v -> {
      if (call.getState() == Call.STATE_RINGING) call.reject(false, null);
      else call.disconnect();
    });
    MainActivity.button(row, "Speaker", v -> Calls.self.speaker());
    setContentView(root);
    Uri h = call.getDetails().getHandle();
    show(h == null ? "" : h.getSchemeSpecificPart());
    call.registerCallback(cb);
    onCall(call.getState());
  }

  void show(String n) {
    String saved = n.isEmpty() ? "Private number" : Tg.contact(this, n);
    if (saved != null) { name.setText(saved); sub.setText(n); return; }
    String known = Tg.cached(n);
    if (known != null) { found(known, n); return; }
    name.setText(n);
    if (call.getState() == Call.STATE_RINGING) Tg.lookup(n, r -> found(r, n));
  }

  void found(String r, String n) {
    name.setText(Tg.tc(r));
    sub.setText(n);
  }

  void onCall(int s) {
    if (s == Call.STATE_DISCONNECTED) finish();
    if (s != Call.STATE_SELECT_PHONE_ACCOUNT) return;
    ArrayList<PhoneAccountHandle> a =
        call.getDetails().getIntentExtras().getParcelableArrayList(Call.AVAILABLE_PHONE_ACCOUNTS);
    String[] items = new String[a.size()];
    for (int i = 0; i < items.length; i++) items[i] = "SIM " + (i + 1);
    new AlertDialog.Builder(this).setCancelable(false)
        .setItems(items, (d, i) -> call.phoneAccountSelected(a.get(i), false)).show();
  }

  @Override protected void onDestroy() {
    if (call != null) call.unregisterCallback(cb);
    super.onDestroy();
  }
}
