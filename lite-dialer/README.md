# Lite Dialer

Android dialer prototype with Telegram TDLib sign-in and caller-name lookup through a bot.

## Setup
1. Open @Truecallertobot in the official Telegram app and press Start manually.
2. In Lite Dialer, open More > Telegram setup and enter your own Telegram API ID and API hash from https://my.telegram.org/apps.
3. Complete the Telegram phone-number, login-code, and (if enabled) 2-step-password prompts.
4. Set Lite Dialer as the default phone app when Android asks.
5. Use Search with Truecaller for a manual lookup or receive a lookup during calls.

The API ID/hash are entered locally in the app; do not commit them to the repository or put them in source code. The app does not automate /start. Phone numbers submitted for lookup are sent to the third-party bot, whose operator may process or retain them.

## Build
The Adda repository contains a separate GitHub Actions workflow for this project. The resulting APK is uploaded as the lite-dialer-debug-apk artifact.

## Notes
This is a prototype. TDLib login, bot availability, carrier number formatting, and in-call behavior still require device testing. TDLib's local database in this prototype is not encrypted; this version is not security-audited.
