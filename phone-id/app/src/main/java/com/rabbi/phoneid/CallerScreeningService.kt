package com.rabbi.phoneid
import android.net.Uri
import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
class CallerScreeningService : CallScreeningService() {
    override fun onScreenCall(details: Call.Details) {
        val response = CallResponse.Builder().setDisallowCall(false).setRejectCall(false)
            .setSkipCallLog(false).setSkipNotification(false).build()
        respondToCall(details, response)
        if (Build.VERSION.SDK_INT < 29 || details.callDirection != Call.Details.DIRECTION_INCOMING) return
        if (!TelegramSettings.automaticEnabled(this)) return
        val number = details.handle?.let { Uri.decode(it.schemeSpecificPart) }?.takeIf { it.isNotBlank() } ?: return
        val work = OneTimeWorkRequestBuilder<CallerLookupWorker>()
            .setInputData(Data.Builder().putString(CallerLookupWorker.KEY_NUMBER, number).build())
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork("phone_id_${number.filter(Char::isDigit)}", ExistingWorkPolicy.KEEP, work)
    }
}
