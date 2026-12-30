package com.rabbi.phoneid
import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
class CallerLookupWorker(c: Context, params: WorkerParameters) : Worker(c, params) {
    override fun doWork(): Result {
        val number = inputData.getString(KEY_NUMBER)?.takeIf { it.isNotBlank() } ?: return Result.failure()
        return try {
            val result = TelegramSessionManager.lookup(applicationContext, number)
            CallerNotification.show(applicationContext, number, result.name)
            Result.success()
        } catch (_: Exception) {
            if (runAttemptCount < 1) Result.retry() else Result.failure()
        }
    }
    companion object { const val KEY_NUMBER = "number" }
}
