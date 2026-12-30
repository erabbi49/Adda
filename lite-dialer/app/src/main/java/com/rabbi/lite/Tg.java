package com.rabbi.lite;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.ContactsContract.PhoneLookup;
import android.text.*;
import android.text.style.*;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;
import java.util.regex.*;
import org.json.*;

class Tg {
  static native int create();
  static native void send(int id, String req);
  static native byte[] receive(double timeout);

  static int id;
  static SharedPreferences p;
  static String dir, state = "", pending;
  static long botChat;
  static Consumer<String> done, onState = s -> {};
  static final Handler ui = new Handler(Looper.getMainLooper());

  static void start(Context c) {
    if (p != null) return;
    p = c.getApplicationContext().getSharedPreferences("tg", 0);
    dir = c.getFilesDir() + "/td";
    System.loadLibrary("tdjson");
    System.loadLibrary("tdw");
    id = create();
    req("getOption", "name", "version");
    new Thread(() -> {
      while (true) {
        byte[] b = receive(10);
        if (b == null) continue;
        try {
          JSONObject o = new JSONObject(new String(b, StandardCharsets.UTF_8));
          ui.post(() -> { try { handle(o); } catch (JSONException ignored) {} });
        } catch (JSONException ignored) {}
      }
    }).start();
  }

  static void req(String type, Object... kv) {
    try {
      JSONObject o = new JSONObject().put("@type", type);
      for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
      send(id, o.toString());
    } catch (JSONException ignored) {}
  }

  static void params() {
    if (p.getInt("api_id", 0) == 0) return;
    req("setTdlibParameters", "database_directory", dir, "api_id", p.getInt("api_id", 0),
        "api_hash", p.getString("api_hash", ""), "system_language_code", "en",
        "device_model", Build.MODEL, "application_version", "0.1");
  }

  static void lookup(String number, Consumer<String> result) {
    pending = number;
    done = result;
    if (state.equals("Ready")) find();
  }

  static void find() {
    // TDLib echoes this token; the handler uses it to identify the bot chat.
    req("searchPublicChat", "username", p.getString("bot", ""), "@extra", "bot");
  }

  static void handle(JSONObject o) throws JSONException {
    switch (o.getString("@type")) {
      case "updateAuthorizationState":
        state = o.getJSONObject("authorization_state").getString("@type").replace("authorizationState", "");
        if (state.equals("WaitTdlibParameters")) params();
        if (state.equals("Ready") && pending != null) find();
        onState.accept(state);
        break;
      case "chat":
        if (pending != null && o.optString("@extra").equals("bot")) {
          botChat = o.getLong("id");
          String q = pending.length() == 11 && pending.startsWith("0") ? "+88" + pending : pending;
          req("sendMessage", "chat_id", botChat, "input_message_content",
              new JSONObject().put("@type", "inputMessageText")
                  .put("text", new JSONObject().put("@type", "formattedText").put("text", q)));
        }
        break;
      case "updateNewMessage":
        JSONObject m = o.getJSONObject("message");
        if (!m.getBoolean("is_outgoing")) reply(m.getLong("chat_id"), m.getJSONObject("content"));
        break;
      case "updateMessageContent":
        reply(o.getLong("chat_id"), o.getJSONObject("new_content"));
        break;
      case "error":
        onState.accept(o.optString("message"));
        break;
    }
  }

  static void reply(long chat, JSONObject content) throws JSONException {
    if (pending == null || chat != botChat || !content.getString("@type").equals("messageText")) return;
    Matcher m = Pattern.compile("(?i)\\bname\\b[^:\\n-]{0,8}[:-]\\s*(.+)")
        .matcher(content.getJSONObject("text").getString("text"));
    if (!m.find()) return;
    String name = m.group(1).trim();
    p.edit().putString("n" + pending, name).apply();
    pending = null;
    done.accept(name);
  }

  static String cached(String number) { return p.getString("n" + number, null); }

  /** Saved contact name, or null. Missing Contacts permission does not block bot lookup. */
  static String contact(Context c, String number) {
    if (c.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != 0) return null;
    Uri u = Uri.withAppendedPath(PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number));
    try (Cursor q = c.getContentResolver().query(u, new String[]{PhoneLookup.DISPLAY_NAME}, null, null, null)) {
      return q != null && q.moveToFirst() ? q.getString(0) : null;
    }
  }

  static CharSequence tc(String name) {
    SpannableString s = new SpannableString(name + "  TC ");
    int from = name.length() + 2;
    s.setSpan(new BackgroundColorSpan(0xFF1A73E8), from, s.length(), 0);
    s.setSpan(new ForegroundColorSpan(0xFFFFFFFF), from, s.length(), 0);
    s.setSpan(new RelativeSizeSpan(.55f), from, s.length(), 0);
    return s;
  }
}
