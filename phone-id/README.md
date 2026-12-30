# Phone ID — Telegram TDLib companion

Standalone Android project stored in the Adda repository under phone-id/. It does not modify the existing Adda web application or Rabbi-sip repository.

## Setup
1. Open @Truecallertobot in the official Telegram app and press Start yourself. Phone ID never sends /start.
2. Create your own Telegram API ID and API hash at https://my.telegram.org/apps.
3. Install Phone ID and connect the same Telegram account inside Phone ID. This is a separate TDLib authorization; Telegram's official app session is not shared with another app.
4. Test manual lookup first. Then grant the Android Call Screening role and enable automatic lookup.

## Privacy and limitations
- Queried phone numbers are sent to @Truecallertobot, a third-party bot. Its operator may process or retain them.
- Uses a normal TDLib user client; no fake human interaction, anti-spam evasion, or rate-limit bypass.
- The bot may reject automated TDLib clients. Successful lookup is not guaranteed until tested using the user's account.
- Only the parsed Server 1 Name field is displayed.
- Calls are allowed immediately; result is shown as a notification. The default dialer's incoming-call UI is not modified.
- TDLib database key is wrapped with Android Keystore AES-GCM.
- A returned name is informational, not proof of SIM registration ownership.

## Build
Use the GitHub Actions workflow at .github/workflows/phone-id-build.yml. Run Build Phone ID APK from the Actions tab. The APK is uploaded as artifact phone-id-debug-apk.

## Device
Application ID: com.rabbi.phoneid
minSdk 26, targetSdk 34, arm64-v8a only.
