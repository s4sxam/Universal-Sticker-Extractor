package app.universal.stickers

import android.content.ClipData
import android.content.Intent
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "StickerStory")
class StickerStoryPlugin : Plugin() {
    private val recipient = "com.instagram.android"
    private val expiryMs = 5 * 60 * 1000L
    private val metaAppId get() = context.getString(R.string.sticker_story_app_id)
    private val directory get() = File(context.cacheDir, "sticker-stories")

    private fun draft(): Intent = Intent("com.instagram.share.ADD_TO_STORY")
        .setPackage(recipient)
        .setType("image/png")
        .putExtra("source_application", metaAppId)

    private fun available(): Boolean =
        metaAppId.matches(Regex("[1-9][0-9]{3,24}")) && draft().resolveActivity(context.packageManager) != null

    private fun purgeExpired() {
        val cutoff = System.currentTimeMillis() - expiryMs
        directory.listFiles()?.filter { it.isFile && it.lastModified() < cutoff }?.forEach { it.delete() }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        purgeExpired()
        val result = JSObject()
        result.put("installed", available())
        call.resolve(result)
    }

    @PluginMethod
    fun shareSticker(call: PluginCall) {
        val input = call.getString("stickerBase64")
        if (input.isNullOrEmpty() || input.length > 11184812 || !available()) {
            call.reject("Instagram or the sticker is unavailable.")
            return
        }
        try {
            val png = Base64.decode(input, Base64.NO_WRAP)
            val info = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(png, 0, png.size, info)
            require(png.size <= 8 * 1024 * 1024 && info.outMimeType == "image/png")
            require(info.outWidth in 1..4096 && info.outHeight in 1..4096)
            purgeExpired()
            val app = context.applicationContext
            val folder = directory
            require(folder.isDirectory || folder.mkdirs())
            val file = File.createTempFile("sticker-", ".png", folder)
            file.writeBytes(png)
            val uri = FileProvider.getUriForFile(app, app.packageName + ".fileprovider", file)
            val intent = draft().apply {
                putExtra("interactive_asset_uri", uri)
                putExtra("top_background_color", color(call, "topColor", "#161325"))
                putExtra("bottom_background_color", color(call, "bottomColor", "#33334A"))
                clipData = ClipData.newRawUri("Sticker", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val expire = Runnable {
                app.revokeUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                file.delete()
            }
            activity.runOnUiThread {
                try {
                    check(intent.resolveActivity(app.packageManager) != null)
                    app.grantUriPermission(recipient, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    activity.startActivity(intent)
                    Handler(Looper.getMainLooper()).postDelayed(expire, expiryMs)
                    call.resolve()
                } catch (_: Exception) {
                    expire.run()
                    call.reject("Couldn’t open Instagram.")
                }
            }
        } catch (_: Exception) {
            call.reject("Couldn’t prepare this PNG.")
        }
    }

    private fun color(call: PluginCall, key: String, fallback: String): String =
        call.getString(key)?.takeIf { it.matches(Regex("#[A-Fa-f0-9]{6}")) } ?: fallback
}
