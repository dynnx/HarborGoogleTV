package app.harbor

import java.io.Closeable
import java.io.IOException
import java.io.InterruptedIOException
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import kotlin.concurrent.thread

/**
 * Keeps a big video flowing on a small stick. A Blu-ray copy can ask for more
 * in a busy scene than one connection gives at that moment. So several fetch
 * what comes next into [memory], where the part furthest from the viewer gets
 * overwritten.
 *
 * Never put this on disk. A stick writes 7 to 10 MB a second, far less than its
 * Wi-Fi brings in, and once that queue is full everything waits for it: picture,
 * sound, remote control and Android itself.
 *
 * Nothing here knows about Android, so it can be tested on a computer.
 */
class ReadAhead private constructor(
  private val url: String,
  private val headers: Map<String, String>,
  private val found: Found,
  memory: ByteBuffer,
  private val free: () -> Unit,
) : Closeable {
  /** What the server said about the file: where it really is, and how long. */
  class Found(val direct: String, val size: Long)

  private class Chunk(val slot: Int, val size: Int) {
    var filled = 0
    var loading = false
  }

  val size = found.size

  private val lock = Object()
  private val slots = (memory.capacity() / CHUNK).toInt()
  private val ahead = slots * 8 / 10
  private val behind = slots - ahead - WORKERS
  private val chunks = HashMap<Long, Chunk>()
  private val unused = ArrayDeque((0 until slots).toList())
  private val last = (size - 1) / CHUNK
  private val reader = memory.duplicate()
  private val workers: List<Thread>

  // All below are read and changed under the lock.
  private var at = 0L
  private var direct = found.direct
  private var allowed = WORKERS
  private var failures = 0
  private var failure: IOException? = null
  private var closed = false

  // The memory is gone for good once freed, so whoever leaves last does that:
  // the workers, a read in progress, or close().
  private var users = WORKERS + 1
  private val open = arrayOfNulls<HttpURLConnection>(WORKERS)

  init {
    val views = List(WORKERS) { memory.duplicate() }
    workers = views.mapIndexed { i, own ->
      thread(isDaemon = true, name = "read-ahead-$i") {
        try {
          work(i, own)
        } finally {
          leave()
        }
      }
    }
  }

  private fun leave() {
    if (synchronized(lock) { --users == 0 }) free()
  }

  /** Bytes from [position], waiting for them if needed. -1 at the end. */
  fun read(position: Long, into: ByteArray, offset: Int, length: Int): Int {
    if (position >= size) return -1
    val index = position / CHUNK
    val within = (position % CHUNK).toInt()
    val chunk: Chunk
    val ready: Int
    synchronized(lock) {
      if (index != at) {
        at = index
        failures = 0
        failure = null
        lock.notifyAll()
      }
      var seen = -1
      var since = System.nanoTime()
      while (true) {
        if (closed) throw IOException("closed")
        val here = chunks[index]
        if (here != null && here.filled > within) {
          chunk = here
          ready = here.filled - within
          users++
          break
        }
        failure?.let { throw IOException(it.message, it) }
        val filled = here?.filled ?: 0
        if (filled != seen) {
          seen = filled
          since = System.nanoTime()
        } else if (System.nanoTime() - since > STUCK_NS) {
          throw IOException("no data for ${STUCK_NS / 1_000_000_000} s")
        }
        try {
          lock.wait(1000)
        } catch (e: InterruptedException) {
          Thread.currentThread().interrupt()
          throw InterruptedIOException()
        }
      }
    }
    // This chunk is the one being watched, so no worker takes its slot now.
    try {
      val n = minOf(length, ready)
      reader.position((chunk.slot * CHUNK).toInt() + within)
      reader.get(into, offset, n)
      return n
    } finally {
      leave()
    }
  }

  /** How many bytes after [position] are already here. */
  fun ready(position: Long): Long = synchronized(lock) {
    var index = position / CHUNK
    var bytes = -(position % CHUNK)
    while (true) {
      val chunk = chunks[index++] ?: break
      bytes += chunk.filled
      if (chunk.filled < chunk.size) break
    }
    bytes.coerceAtLeast(0)
  }

  override fun close() {
    val busy = synchronized(lock) {
      if (closed) return
      closed = true
      lock.notifyAll()
      open.filterNotNull()
    }
    workers.forEach { it.interrupt() }
    // A worker waiting for the network would hold on to the memory for up to 20
    // seconds, just when the next video wants it. Hanging up is network work
    // too, which the screen's thread may not do.
    if (busy.isNotEmpty()) thread(isDaemon = true) { busy.forEach { runCatching { it.disconnect() } } }
    leave()
  }

  private fun work(me: Int, into: ByteBuffer) {
    while (true) {
      var index = 0L
      var chunk: Chunk? = null
      synchronized(lock) {
        while (!closed) {
          if (me < allowed && failure == null) next()?.let { index = it.first; chunk = it.second }
          if (chunk != null) break
          try {
            lock.wait()
          } catch (e: InterruptedException) {
            return
          }
        }
      }
      val mine = chunk ?: return
      try {
        fetch(me, index, mine, into)
        synchronized(lock) { failures = 0 }
      } catch (e: IOException) {
        if (!recover(e)) return
      } finally {
        synchronized(lock) {
          mine.loading = false
          lock.notifyAll()
        }
      }
    }
  }

  // The nearest part still missing, from where the viewer is.
  private fun next(): Pair<Long, Chunk>? {
    for (index in at..minOf(at + ahead, last)) {
      val known = chunks[index]
      if (known != null) {
        if (known.loading || known.filled == known.size) continue
        known.loading = true
        return index to known
      }
      val slot = unused.removeFirstOrNull() ?: takeSlot() ?: return null
      val chunk = Chunk(slot, minOf(CHUNK, size - index * CHUNK).toInt())
      chunk.loading = true
      chunks[index] = chunk
      return index to chunk
    }
    return null
  }

  private fun takeSlot(): Int? {
    val furthest = chunks.entries
      .filter { !it.value.loading && !wanted(it.key) }
      .maxByOrNull { if (it.key < at) at - it.key else it.key - at } ?: return null
    chunks.remove(furthest.key)
    return furthest.value.slot
  }

  private fun wanted(index: Long) = index in (at - behind)..(at + ahead)

  private fun fetch(me: Int, index: Long, chunk: Chunk, into: ByteBuffer) {
    val from = synchronized(lock) { direct }
    val start = index * CHUNK
    val connection = open(from, headers, start + chunk.filled, start + chunk.size - 1)
    var whole = false
    synchronized(lock) { open[me] = connection }
    try {
      if (connection.responseCode != HttpURLConnection.HTTP_PARTIAL) {
        throw Refused(connection.responseCode, from)
      }
      // After a redirect, the next parts go straight to where it led.
      if (from == url) synchronized(lock) { direct = connection.url.toString() }
      val input = connection.inputStream
      val buffer = ByteArray(64 * 1024)
      while (chunk.filled < chunk.size) {
        val n = input.read(buffer, 0, minOf(buffer.size, chunk.size - chunk.filled))
        if (n < 0) throw IOException("cut off")
        into.position((chunk.slot * CHUNK).toInt() + chunk.filled)
        into.put(buffer, 0, n)
        synchronized(lock) {
          chunk.filled += n
          lock.notifyAll()
          // The viewer jumped elsewhere; what is here already stays usable.
          if (closed || !wanted(index)) return
        }
      }
      whole = input.read() < 0
    } finally {
      synchronized(lock) { open[me] = null }
      // Read to its end, a connection is used again for the next part.
      if (!whole) connection.disconnect()
    }
  }

  /** False when the worker should stop for good. */
  private fun recover(e: IOException): Boolean {
    val pause = synchronized(lock) {
      if (closed) return false
      failures++
      if (e is Refused) {
        // Busy: the service wants fewer connections. Anything else usually means
        // the direct link ran out, so the next try starts from the first one.
        if (e.code == 429 || e.code == 503 || e.code == 509) allowed = 1
        else if (direct == e.from) direct = url
      }
      if (failures > MAX_FAILURES) failure = e
      (250L * failures).coerceAtMost(3000)
    }
    return try {
      Thread.sleep(pause)
      true
    } catch (i: InterruptedException) {
      false
    }
  }

  private class Refused(val code: Int, val from: String) : IOException("Response code: $code")

  companion object {
    private const val CHUNK = 2L * 1024 * 1024
    private const val WORKERS = 3
    private const val MAX_FAILURES = 8
    private const val STUCK_NS = 60_000_000_000L

    /** Anything smaller plays well from memory alone. */
    const val BIG = 2L * 1024 * 1024 * 1024
    const val LEAST_ROOM = 32L * 1024 * 1024
    const val MOST_ROOM = 64L * 1024 * 1024

    /** Null when the server cannot hand out parts of the file. */
    fun look(url: String, headers: Map<String, String>): Found? {
      val connection = open(url, headers, 0, 0)
      try {
        if (connection.responseCode != HttpURLConnection.HTTP_PARTIAL) return null
        val size = connection.getHeaderField("Content-Range")?.substringAfterLast('/')?.toLongOrNull()
        return size?.let { Found(connection.url.toString(), it) }
      } finally {
        connection.disconnect()
      }
    }

    /** [free] is called once, when nothing touches [memory] any more. */
    fun start(url: String, headers: Map<String, String>, found: Found, memory: ByteBuffer, free: () -> Unit) =
      ReadAhead(url, headers, found, memory, free)

    // Follows redirects itself: Java will not go from http to https on its own.
    private fun open(url: String, headers: Map<String, String>, from: Long, to: Long): HttpURLConnection {
      var target = URL(url)
      repeat(10) {
        val connection = target.openConnection() as HttpURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 20_000
        connection.readTimeout = 20_000
        headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
        connection.setRequestProperty("Range", "bytes=$from-$to")
        connection.setRequestProperty("Accept-Encoding", "identity")
        if (connection.responseCode !in listOf(301, 302, 303, 307, 308)) return connection
        val location = connection.getHeaderField("Location")
        connection.disconnect()
        target = URL(target, location ?: throw IOException("redirect to nowhere"))
      }
      throw IOException("too many redirects")
    }
  }
}
