package com.rabbi.phoneid
import android.content.Context
object TelegramSettings {
    private const val PREFS = "phone_id_settings"
    fun saveApi(c: Context, id: Int, hash: String) { c.getSharedPreferences(PREFS, 0).edit().putInt("api_id", id).putString("api_hash", hash.trim()).apply() }
    fun apiId(c: Context) = c.getSharedPreferences(PREFS, 0).getInt("api_id", 0)
    fun apiHash(c: Context) = c.getSharedPreferences(PREFS, 0).getString("api_hash", "").orEmpty()
    fun automaticEnabled(c: Context) = c.getSharedPreferences(PREFS, 0).getBoolean("automatic", false)
    fun setAutomaticEnabled(c: Context, enabled: Boolean) { c.getSharedPreferences(PREFS, 0).edit().putBoolean("automatic", enabled).apply() }
}
