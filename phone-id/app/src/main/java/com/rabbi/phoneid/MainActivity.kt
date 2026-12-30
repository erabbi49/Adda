package com.rabbi.phoneid
import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var apiId: EditText
    private lateinit var apiHash: EditText
    private lateinit var auth: EditText
    private lateinit var status: TextView
    private lateinit var result: TextView
    private lateinit var role: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(24, 24, 24, 24) }
        fun heading(t: String) { root.addView(TextView(this).apply { text = t; textSize = 22f; setPadding(0, 18, 0, 8) }) }
        fun note(t: String) { root.addView(TextView(this).apply { text = t; textSize = 14f; setPadding(0, 4, 0, 10) }) }
        fun field(h: String, type: Int): EditText = EditText(this).apply { hint = h; inputType = type; isSingleLine = true; root.addView(this, ViewGroup.LayoutParams(-1, -2)) }
        fun button(t: String, action: () -> Unit) { root.addView(Button(this).apply { text = t; setOnClickListener { action() } }, ViewGroup.LayoutParams(-1, -2)) }

        heading("Phone ID")
        note("Standalone caller-ID companion. It does not replace your default Phone app.")
        heading("Telegram account")
        note("First start @Truecallertobot manually in the official Telegram app. Then connect the same account here. Phone ID never sends /start. Queried numbers are sent to the third-party bot.")
        apiId = field("Telegram API ID", InputType.TYPE_CLASS_NUMBER)
        apiHash = field("Telegram API Hash", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
        apiId.setText(TelegramSettings.apiId(this).takeIf { it > 0 }?.toString().orEmpty())
        apiHash.setText(TelegramSettings.apiHash(this))
        status = TextView(this).apply { text = TelegramSessionManager.state(); root.addView(this) }
        button("Connect Telegram") {
            val id = apiId.text.toString().toIntOrNull() ?: 0
            val hash = apiHash.text.toString().trim()
            if (id <= 0 || hash.isBlank()) status.text = "Enter API ID and hash from my.telegram.org."
            else { TelegramSettings.saveApi(this, id, hash); TelegramSessionManager.start(this, id, hash) }
        }
        auth = field("Enter only when Telegram requests it", InputType.TYPE_CLASS_TEXT)
        button("Continue Telegram login") {
            runCatching { TelegramSessionManager.submitAuth(auth.text.toString()); auth.text.clear() }
                .onFailure { status.text = it.message ?: "Login input failed." }
        }
        button("Log out Telegram from Phone ID") { TelegramSessionManager.logout() }

        heading("Manual lookup")
        val number = field("Phone number, e.g. +8801XXXXXXXXX", InputType.TYPE_CLASS_PHONE)
        result = TextView(this).apply { text = "Only the extracted name will be displayed."; textSize = 18f; root.addView(this) }
        button("Search number") {
            result.text = "Searching…"
            Thread {
                val outcome = runCatching { TelegramSessionManager.lookup(this, number.text.toString()) }
                runOnUiThread { result.text = outcome.fold({ it.name }, { "Lookup unavailable: ${it.message}" }) }
            }.start()
        }

        heading("Automatic caller ID")
        role = TextView(this).apply { root.addView(this) }
        button("Enable / pause automatic lookup") { toggleRole() }
        note("Calls are allowed immediately. Lookup runs in the background and displays a notification; it does not change the incoming-call screen of your default dialer.")
        setContentView(ScrollView(this).apply { addView(root) })
        TelegramSessionManager.setListener { s -> runOnUiThread { status.text = s } }
        TelegramSessionManager.startSaved(this)
        refreshRole()
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 90)
    }

    private fun toggleRole() {
        if (Build.VERSION.SDK_INT < 29) { role.text = "Call Screening requires Android 10 or newer."; return }
        val rm = getSystemService(Context.ROLE_SERVICE) as RoleManager
        if (!rm.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)) { role.text = "Call Screening role unavailable."; return }
        if (rm.isRoleHeld(RoleManager.ROLE_CALL_SCREENING)) {
            TelegramSettings.setAutomaticEnabled(this, !TelegramSettings.automaticEnabled(this)); refreshRole()
        } else {
            @Suppress("DEPRECATION")
            startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING), 91)
        }
    }
    @Deprecated("Android role callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 91) {
            val rm = getSystemService(Context.ROLE_SERVICE) as RoleManager
            TelegramSettings.setAutomaticEnabled(this, resultCode == RESULT_OK && rm.isRoleHeld(RoleManager.ROLE_CALL_SCREENING))
            refreshRole()
        }
    }
    private fun refreshRole() {
        if (!::role.isInitialized) return
        val held = Build.VERSION.SDK_INT >= 29 && (getSystemService(Context.ROLE_SERVICE) as RoleManager).isRoleHeld(RoleManager.ROLE_CALL_SCREENING)
        val enabled = held && TelegramSettings.automaticEnabled(this)
        role.text = if (enabled) "Automatic lookup enabled." else "Automatic lookup paused. Default Phone app unchanged."
    }
}
