package com.rabbi.phoneid
import android.content.Context
import android.os.Build
import org.drinkless.tdlib.Client
import org.drinkless.tdlib.TdApi
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

object TelegramSessionManager {
    const val BOT = "Truecallertobot"
    private val monitor = Object()
    private val lock = ReentrantLock(true)
    @Volatile private var client: Client? = null
    @Volatile private var context: Context? = null
    @Volatile private var authorized = false
    @Volatile private var mode = "none"
    @Volatile private var stateText = "Not connected"
    @Volatile private var chatId = 0L
    @Volatile private var listener: ((String) -> Unit)? = null
    @Volatile private var pending: Pending? = null
    private data class Pending(val number: String, val since: Long, val latch: CountDownLatch = CountDownLatch(1),
        @Volatile var outgoingMessageId: Long = 0L,
        @Volatile var name: String? = null, @Volatile var error: String? = null)

    fun state() = stateText
    fun isAuthorized() = authorized
    fun setListener(l: ((String) -> Unit)?) { listener = l; l?.invoke(stateText) }

    @Synchronized fun start(c: Context, apiId: Int, apiHash: String) {
        require(apiId > 0 && apiHash.isNotBlank()) { "Enter your Telegram API ID and hash." }
        if (client != null) return
        context = c.applicationContext
        setState("Starting Telegram client…")
        runCatching { Client.execute(TdApi.SetLogVerbosityLevel(1)) }
        client = Client.create({ onUpdate(it, apiId, apiHash) }, null, null)
        client?.send(TdApi.GetOption("version"), Client.ResultHandler { r -> if (r is TdApi.Error) setState("TDLib: ${r.message}") })
    }

    fun startSaved(c: Context) {
        val id = TelegramSettings.apiId(c)
        val hash = TelegramSettings.apiHash(c)
        if (id > 0 && hash.isNotBlank()) start(c, id, hash)
    }

    fun logout() {
        authorized = false; chatId = 0L
        client?.send(TdApi.LogOut(), Client.ResultHandler { r -> setState(if (r is TdApi.Error) "Logout error: ${r.message}" else "Logged out.") })
            ?: setState("Not connected")
    }

    fun submitAuth(v: String) {
        val td = client ?: error("Tap Connect Telegram first.")
        val value = v.trim()
        require(value.isNotBlank()) { "Enter the requested value." }
        val fn: TdApi.Function<*> = when (mode) {
            "phone" -> TdApi.SetAuthenticationPhoneNumber(value, null)
            "code" -> TdApi.CheckAuthenticationCode(value)
            "password" -> TdApi.CheckAuthenticationPassword(value)
            "email" -> TdApi.SetAuthenticationEmailAddress(value)
            "email_code" -> TdApi.CheckAuthenticationEmailCode(TdApi.EmailAddressAuthenticationCode(value))
            else -> error("Telegram is not asking for a login value.")
        }
        td.send(fn, Client.ResultHandler { r -> if (r is TdApi.Error) setState("Login error ${r.code}: ${r.message}") })
        setState("Submitting Telegram login…")
    }

    private fun onUpdate(u: TdApi.Object, apiId: Int, apiHash: String) {
        when (u) {
            is TdApi.UpdateAuthorizationState -> onAuth(u.authorizationState, apiId, apiHash)
            is TdApi.UpdateNewMessage -> onMessage(u.message)
            is TdApi.UpdateMessageSendSucceeded -> onOutgoingMessageSucceeded(u.message)
        }
    }

    private fun onAuth(s: TdApi.AuthorizationState, apiId: Int, apiHash: String) {
        when (s) {
            is TdApi.AuthorizationStateWaitTdlibParameters -> {
                val c = context ?: return
                val db = File(c.filesDir, "tdlib").apply { mkdirs() }
                val f = File(c.filesDir, "tdlib_files").apply { mkdirs() }
                val p = TdApi.SetTdlibParameters().apply {
                    databaseDirectory = db.absolutePath; filesDirectory = f.absolutePath
                    databaseEncryptionKey = TdlibDatabaseKey.get(c)
                    useFileDatabase = true; useChatInfoDatabase = true; useMessageDatabase = true; useSecretChats = false
                    this.apiId = apiId; this.apiHash = apiHash
                    systemLanguageCode = "en"; deviceModel = "Android ${Build.MODEL}"
                    systemVersion = Build.VERSION.RELEASE ?: "Android"; applicationVersion = "1.3.0"
                }
                client?.send(p, Client.ResultHandler { r -> if (r is TdApi.Error) setState("TDLib setup failed: ${r.message}") })
            }
            is TdApi.AuthorizationStateWaitPhoneNumber -> { authorized = false; mode = "phone"; setState("Enter Telegram phone number.") }
            is TdApi.AuthorizationStateWaitCode -> { authorized = false; mode = "code"; setState("Enter the Telegram login code.") }
            is TdApi.AuthorizationStateWaitPassword -> { authorized = false; mode = "password"; setState("Enter Telegram 2-Step password.") }
            is TdApi.AuthorizationStateWaitEmailAddress -> { authorized = false; mode = "email"; setState("Enter Telegram account email.") }
            is TdApi.AuthorizationStateWaitEmailCode -> { authorized = false; mode = "email_code"; setState("Enter Telegram email verification code.") }
            is TdApi.AuthorizationStateWaitOtherDeviceConfirmation -> { authorized = false; setState("Confirm Telegram login on another device: ${s.link}") }
            is TdApi.AuthorizationStateReady -> { mode = "none"; authorized = true; setState("Connected. Resolving @$BOT…"); resolveBot() }
            is TdApi.AuthorizationStateLoggingOut -> { authorized = false; setState("Logging out…") }
            is TdApi.AuthorizationStateClosed -> { authorized = false; setState("Session closed.") }
            else -> setState("Telegram authorization: ${s.javaClass.simpleName}")
        }
        synchronized(monitor) { monitor.notifyAll() }
    }

    private fun resolveBot() {
        client?.send(TdApi.SearchPublicChat(BOT), Client.ResultHandler { r ->
            when (r) {
                is TdApi.Chat -> { chatId = r.id; setState("Bot chat found. Ready.") }
                is TdApi.Error -> setState("Cannot open @$BOT. Start it manually in Telegram first. (${r.message})")
            }
        })
    }

    private fun waitBot(): Long {
        if (chatId != 0L) return chatId
        val latch = CountDownLatch(1); var found = 0L; var err = ""
        client?.send(TdApi.SearchPublicChat(BOT), Client.ResultHandler { r ->
            if (r is TdApi.Chat) { found = r.id; chatId = r.id }
            if (r is TdApi.Error) err = r.message
            latch.countDown()
        }) ?: error("Connect Telegram first.")
        check(latch.await(10, TimeUnit.SECONDS)) { "Timed out finding @$BOT." }
        check(found != 0L) { err.ifBlank { "Open @$BOT and press Start first." } }
        return found
    }

    fun lookup(c: Context, number: String, timeoutMs: Long = 18000): CallerResult {
        if (client == null) startSaved(c)
        val deadline = System.currentTimeMillis() + 12000
        synchronized(monitor) {
            while (!authorized && System.currentTimeMillis() < deadline) {
                if (stateText.startsWith("Enter ")) break
                monitor.wait(deadline - System.currentTimeMillis())
            }
        }
        check(authorized) { "Connect your Telegram account in Phone ID first." }
        require(number.isNotBlank()) { "Enter a phone number." }
        return lock.withLock {
            val td = client ?: error("Telegram client is not running.")
            val target = waitBot()
            val p = Pending(number.trim(), System.currentTimeMillis())
            pending = p
            val content = TdApi.InputMessageText(TdApi.FormattedText(p.number, null), null, true)
            td.send(TdApi.SendMessage(target, null, null, null, null, content), Client.ResultHandler { r ->
                when (r) {
                    is TdApi.Message -> p.outgoingMessageId = r.id
                    is TdApi.Error -> { p.error = "Telegram send failed: ${r.message}"; p.latch.countDown() }
                }
            })
            val received = p.latch.await(timeoutMs, TimeUnit.MILLISECONDS)
            pending = null
            check(received) { "No reply from @$BOT. Confirm you started the bot and it accepts TDLib clients." }
            p.error?.let { error(it) }
            CallerResult(p.name ?: error("Bot replied, but no Server 1 Name was found."))
        }
    }

    private fun onOutgoingMessageSucceeded(message: TdApi.Message) {
        val p = pending ?: return
        if (message.chatId != chatId || !message.isOutgoing) return
        val sentText = (message.content as? TdApi.MessageText)?.text?.text ?: return
        if (sameNumber(sentText, p.number)) p.outgoingMessageId = message.id
    }

    private fun onMessage(m: TdApi.Message) {
        if (m.chatId != chatId) return
        val p = pending ?: return

        if (m.isOutgoing) {
            val sentText = (m.content as? TdApi.MessageText)?.text?.text ?: return
            if (sameNumber(sentText, p.number)) p.outgoingMessageId = m.id
            return
        }

        val text = (m.content as? TdApi.MessageText)?.text?.text ?: return
        if (System.currentTimeMillis() - p.since > 90000) return

        // Prefer a Telegram reply-to match. TDLib may first return a temporary
        // outgoing message ID, then replace it in UpdateMessageSendSucceeded.
        val replyToId = (m.replyTo as? TdApi.MessageReplyToMessage)?.messageId ?: 0L
        val replyMatches = p.outgoingMessageId != 0L && replyToId == p.outgoingMessageId
        val numberMatches = hasNumber(text, p.number)

        // Some bot versions put the number only in the quoted-message card.
        // In that case, accept a fresh structured result from this bot chat while
        // exactly one lookup is pending. The lookup lock serializes requests.
        val isRecent = m.date.toLong() * 1000L >= p.since - 5000L
        val looksLikeResult = text.contains("Server 1", ignoreCase = true) &&
            Regex("(?im)^\\s*Name\\s*:").containsMatchIn(text)

        if (!replyMatches && !numberMatches && !(isRecent && looksLikeResult)) return
        val extracted = extractName(text) ?: return
        p.name = extracted
        p.latch.countDown()
    }

    private fun sameNumber(a: String, b: String): Boolean {
        val x = a.filter(Char::isDigit)
        val y = b.filter(Char::isDigit)
        return x.isNotEmpty() && x == y
    }

    private fun hasNumber(text: String, number: String): Boolean {
        val all = text.filter(Char::isDigit); val n = number.filter(Char::isDigit)
        return n.length >= 7 && (all.contains(n) || all.contains(n.takeLast(8)))
    }
    private fun extractName(text: String): String? {
        val block = Regex("(?is)Server\\s*1\\s*:\\s*(.*?)(?=Server\\s*2\\s*:|Last\\s*Seen\\s*:|$)").find(text)?.groupValues?.get(1) ?: return null
        return Regex("(?im)^\\s*Name\\s*:\\s*(.+?)\\s*$").find(block)?.groupValues?.get(1)?.trim()
            ?.takeIf { it.isNotBlank() }
    }
    private fun setState(s: String) { stateText = s; listener?.invoke(s); synchronized(monitor) { monitor.notifyAll() } }
}
