package com.aether.fotos

import android.content.Context
import android.provider.MediaStore
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File

class AutoBackupWorker(appContext: Context, workerParams: WorkerParameters) :
    CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        Log.d("AetherFotos", "Starte Auto-Backup im Hintergrund...")

        // In der echten App würde die Tunnel-URL aus den SharedPreferences geladen
        val tunnelUrl = "https://ihr-tunnel-url.trycloudflare.com" 
        
        val newPhotos = getNewPhotosFromGallery()

        val client = OkHttpClient()

        for (photoPath in newPhotos) {
            try {
                val file = File(photoPath)
                val requestBody = MultipartBody.Builder()
                    .setType(MultipartBody.FORM)
                    .addFormDataPart(
                        "photo",
                        file.name,
                        file.asRequestBody("image/*".toMediaTypeOrNull())
                    )
                    .build()

                val request = Request.Builder()
                    .url("$tunnelUrl/api/photos/upload")
                    .post(requestBody)
                    .build()

                val response = client.newCall(request).execute()
                if (response.isSuccessful) {
                    Log.d("AetherFotos", "Upload erfolgreich: ${file.name}")
                    // Hier: Foto als 'hochgeladen' in lokaler SQLite markieren
                }
            } catch (e: Exception) {
                Log.e("AetherFotos", "Fehler beim Upload: ${e.message}")
            }
        }

        return Result.success()
    }

    private fun getNewPhotosFromGallery(): List<String> {
        val photos = mutableListOf<String>()
        val projection = arrayOf(MediaStore.Images.Media.DATA)
        // Hier würde man filtern nach Datum (z.B. nur Bilder seit dem letzten Backup)
        val cursor = applicationContext.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            null,
            null,
            "${MediaStore.Images.Media.DATE_ADDED} DESC LIMIT 10"
        )

        cursor?.use {
            val columnIndex = it.getColumnIndexOrThrow(MediaStore.Images.Media.DATA)
            while (it.moveToNext()) {
                photos.add(it.getString(columnIndex))
            }
        }
        return photos
    }
}
