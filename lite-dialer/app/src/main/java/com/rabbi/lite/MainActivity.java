package com.rabbi.lite;

import android.Manifest;
import android.app.*;
import android.app.role.RoleManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.telecom.TelecomManager;
import android.view.*;
import android.widget.*;
import java.util.function.Consumer;

public class MainActivity extends Activity {
  TextView name;
  EditText num;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    Tg.start(this);
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(1);
    root.setGravity(Gravity.BOTTOM);
    root.setPadding(32, 32, 32, 64);
    name = text(root, 24);
    num = new EditText(this);
    num.setTextSize(30);
    num.setGravity(Gravity.CENTER);
    num.setShowSoftInputOnFocus(false);
    root.addView(num);
    GridLayout g = new GridLayout(this);
    g.setColumnCount(3);
    for (String k : "1 2 3 4 5 6 7 8 9 * 0 #".split(" ")) {
      Button key = new Button(this);
      key.setText(k);
      key.setTextSize(24);
      key.setOnClickListener(v -> { num.append(k); name.setText(""); });
      if (k.equals("0")) key.setOnLongClickListener(v -> { num.append("+"); return true; });
      GridLayout.LayoutParams lp = new GridLayout.LayoutParams(
          GridLayout.spec(GridLayout.UNDEFINED), GridLayout.spec(GridLayout.UNDEFINED, 1f));
      lp.width = 0;
      g.addView(key, lp);
    }
    root.addView(g);
    LinearLayout row = new LinearLayout(this);
    root.addView(row);
    button(row, "More", this::more);
    button(row, "Call", v -> call());
    button(row, "⌫", v -> {
      int n = num.length();
      if (n > 0) num.getText().delete(n - 1, n);
      name.setText("");
    });
    setContentView(root);
    Uri data = getIntent().getData();
    if (data != null) num.setText(data.getSchemeSpecificPart());
    Tg.onState = s -> {
      if (s.equals("WaitPhoneNumber") || s.equals("WaitCode") || s.equals("WaitPassword")) setup();
      else if (!s.startsWith("Wait")) Toast.makeText(this, "Telegram: " + s, Toast.LENGTH_LONG).show();
    };
    if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED
        || checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[]{Manifest.permission.CALL_PHONE, Manifest.permission.READ_CONTACTS}, 0);
    }
    role();
  }

  @Override protected void onDestroy() {
    Tg.onState = s -> {};
    super.onDestroy();
  }

  void role() {
    RoleManager r = getSystemService(RoleManager.class);
    if (!r.isRoleHeld(RoleManager.ROLE_DIALER))
      startActivityForResult(r.createRequestRoleIntent(RoleManager.ROLE_DIALER), 1);
  }

  @Override protected void onActivityResult(int q, int r, Intent d) {
    super.onActivityResult(q, r, d);
    requestPermissions(new String[]{Manifest.permission.CALL_PHONE, Manifest.permission.READ_CONTACTS}, 0);
  }

  void call() {
    String n = num.getText().toString();
    if (!n.isEmpty() && checkSelfPermission(Manifest.permission.CALL_PHONE) == 0)
      getSystemService(TelecomManager.class).placeCall(Uri.fromParts("tel", n, null), null);
  }

  void more(View v) {
    PopupMenu m = new PopupMenu(this, v);
    m.getMenu().add(0, 1, 0, "Search with Truecaller");
    m.getMenu().add(0, 2, 0, "Telegram setup");
    m.getMenu().add(0, 3, 0, "Set as default dialer");
    m.setOnMenuItemClickListener(i -> {
      if (i.getItemId() == 1) search();
      else if (i.getItemId() == 2) setup();
      else role();
      return true;
    });
    m.show();
  }

  void search() {
    String n = num.getText().toString();
    if (n.isEmpty()) return;
    String saved = Tg.contact(this, n);
    if (saved != null) name.setText(saved);
    else if (!Tg.state.equals("Ready")) setup();
    else {
      name.setText("Searching…");
      Tg.lookup(n, r -> name.setText(Tg.tc(r)));
    }
  }

  void setup() {
    switch (Tg.state) {
      case "WaitPhoneNumber": ask("Phone (+880…)", s -> Tg.req("setAuthenticationPhoneNumber", "phone_number", s)); break;
      case "WaitCode": ask("Telegram code", s -> Tg.req("checkAuthenticationCode", "code", s)); break;
      case "WaitPassword": ask("2FA password", s -> Tg.req("checkAuthenticationPassword", "password", s)); break;
      case "Ready": ask("Bot link or username", s -> Tg.p.edit().putString("bot", bot(s)).apply()); break;
      default:
        ask("api_id", a -> ask("api_hash", h -> ask("Bot link or username", u -> {
          if (!a.trim().matches("\\d{1,9}")) return;
          Tg.p.edit().putInt("api_id", Integer.parseInt(a.trim())).putString("api_hash", h.trim())
              .putString("bot", bot(u)).apply();
          Tg.params();
        })));
    }
  }

  static String bot(String s) { return s.trim().replaceAll(".*/|@", ""); }

  void ask(String title, Consumer<String> ok) {
    EditText e = new EditText(this);
    new AlertDialog.Builder(this).setTitle(title).setView(e)
        .setPositiveButton("OK", (d, w) -> ok.accept(e.getText().toString().trim())).show();
  }

  static TextView text(LinearLayout root, int size) {
    TextView t = new TextView(root.getContext());
    t.setTextSize(size);
    t.setGravity(Gravity.CENTER);
    root.addView(t);
    return t;
  }

  static void button(LinearLayout row, String label, View.OnClickListener l) {
    Button b = new Button(row.getContext());
    b.setText(label);
    b.setOnClickListener(l);
    row.addView(b, new LinearLayout.LayoutParams(0, -2, 1));
  }
}
