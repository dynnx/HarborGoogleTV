package app.harbor

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.SharedMemory
import android.system.ErrnoException
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import java.io.Closeable
import java.io.IOException

/**
 * Hands ExoPlayer one video, through [ReadAhead] when it is a big file and the
 * stick has memory for it, and straight from the network otherwise.
 */
@OptIn(UnstableApi::class)
class ReadAheadFactory(
  private val url: String,
  private val headers: Map<String, String>,
  private val context: Context,
  private val plain: DataSource.Factory,
) : DataSource.Factory, Closeable {
  private var looked = false
  private var closed = false
  private var ahead: ReadAhead? = null

  // Where a small file really is, so its first opening need not ask again.
  private var shortcut: Uri? = null

  override fun createDataSource(): DataSource = Source(plain.createDataSource())

  // The first call asks the server. That happens outside the lock, because
  // close() runs on the screen's thread and must never wait for the network.
  private fun ahead(): ReadAhead? {
    synchronized(this) { if (looked || closed) return ahead }
    val found = try {
      ReadAhead.look(url, headers)
    } catch (e: IOException) {
      // Stopped while asking, or a hiccup: the normal way reports it if it lasts.
      return null
    }
    synchronized(this) {
      if (looked || closed) return ahead
      looked = true
      return found?.let(::begin)
    }
  }

  private fun begin(found: ReadAhead.Found): ReadAhead? {
    if (found.size < ReadAhead.BIG) {
      shortcut = Uri.parse(found.direct)
      return null
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) return null
    val room = room()
    if (room < ReadAhead.LEAST_ROOM) return null
    // Outside the app's Java memory, which ExoPlayer's own buffer already half fills.
    val shared = try {
      SharedMemory.create("read-ahead", room.toInt())
    } catch (e: ErrnoException) {
      return null
    }
    val memory = try {
      shared.mapReadWrite()
    } catch (e: ErrnoException) {
      shared.close()
      return null
    }
    Log.i("HarborPlayer", "reading ahead: ${found.size shr 20} MB file, ${room shr 20} MB memory")
    ahead = ReadAhead.start(url, headers, found, memory) {
      SharedMemory.unmap(memory)
      shared.close()
    }
    return ahead
  }

  // A third of what is left above the point where Android starts closing apps.
  private fun room(): Long {
    val info = ActivityManager.MemoryInfo()
    (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(info)
    return minOf((info.availMem - info.threshold) / 3, ReadAhead.MOST_ROOM)
  }

  @Synchronized
  override fun close() {
    closed = true
    ahead?.close()
    ahead = null
  }

  private inner class Source(private val direct: DataSource) : DataSource {
    private var from: ReadAhead? = null
    private var spec: DataSpec? = null
    private var position = 0L
    private var left = 0L

    override fun addTransferListener(listener: TransferListener) = direct.addTransferListener(listener)

    override fun open(dataSpec: DataSpec): Long {
      spec = dataSpec
      val shared = if (dataSpec.uri.toString() == url) ahead() else null
      if (shared == null) {
        val quick = synchronized(this@ReadAheadFactory) { shortcut.also { shortcut = null } }
        return direct.open(if (quick != null) dataSpec.withUri(quick) else dataSpec)
      }
      if (dataSpec.position > shared.size) {
        throw DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE)
      }
      from = shared
      position = dataSpec.position
      left = shared.size - position
      if (dataSpec.length != C.LENGTH_UNSET.toLong()) left = minOf(left, dataSpec.length)
      return left
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
      val shared = from ?: return direct.read(buffer, offset, length)
      if (length == 0) return 0
      if (left == 0L) return C.RESULT_END_OF_INPUT
      val n = shared.read(position, buffer, offset, minOf(length.toLong(), left).toInt())
      if (n < 0) return C.RESULT_END_OF_INPUT
      position += n
      left -= n
      return n
    }

    override fun getUri(): Uri? = if (from != null) spec?.uri else direct.uri

    override fun getResponseHeaders(): Map<String, List<String>> =
      if (from != null) emptyMap() else direct.responseHeaders

    override fun close() {
      if (from == null) direct.close()
      from = null
      spec = null
    }
  }
}
