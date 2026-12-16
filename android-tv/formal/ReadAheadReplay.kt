import app.harbor.ReadAhead
import java.io.IOException
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.nio.ByteBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlin.random.Random
import kotlin.system.exitProcess

// Replays on the real ReadAhead.kt what ReadAhead.tla says could go wrong.
// replay.sh compiles and runs it.

const val CHUNK = 2L * 1024 * 1024
const val FILM = 3L * 1024 * 1024 * 1024 + 12_345

fun byteAt(p: Long): Byte = (p * 31 + (p shr 13) * 7 + (p shr 21)).toByte()

/** A web server for one film. [act] decides how each request goes. */
class Server(var act: (chunk: Long, nth: Int) -> Act) {
  enum class Act { SERVE, SLOW, BUSY_ERROR, HANG_UP, SILENT }

  private val socket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
  private val count = AtomicInteger()
  val url = "http://127.0.0.1:${socket.localPort}/film"

  init {
    thread(isDaemon = true) { while (true) socket.accept().let { thread(isDaemon = true) { runCatching { serve(it) } } } }
  }

  private fun serve(s: Socket) = s.use {
    val input = s.getInputStream().bufferedReader()
    val out = s.getOutputStream()
    while (true) {
      val lines = generateSequence { input.readLine() }.takeWhile { it.isNotEmpty() }.toList()
      if (lines.isEmpty()) return
      val (from, to) = lines.first { it.startsWith("Range", true) }.substringAfter("=").split("-").map { it.toLong() }
      when (val how = act(from / CHUNK, count.incrementAndGet())) {
        Act.HANG_UP -> return
        Act.SILENT -> Thread.sleep(120_000)
        Act.BUSY_ERROR -> out.write("HTTP/1.1 500 no\r\nContent-Length: 0\r\n\r\n".toByteArray())
        else -> body(out, from, to, how == Act.SLOW)
      }
    }
  }

  private fun body(out: OutputStream, from: Long, to: Long, slow: Boolean) {
    out.write("HTTP/1.1 206 ok\r\nContent-Length: ${to - from + 1}\r\nContent-Range: bytes $from-$to/$FILM\r\n\r\n".toByteArray())
    var p = from
    while (p <= to) {
      val piece = ByteArray(minOf(16_384L, to - p + 1).toInt()) { byteAt(p + it) }
      out.write(piece)
      p += piece.size
      if (slow) Thread.sleep(40)
    }
  }
}

class Film(server: Server) {
  private val memory = ByteBuffer.allocateDirect(32 * 1024 * 1024)
  private val freed = CountDownLatch(1)
  val ahead = ReadAhead.start(server.url, emptyMap(), ReadAhead.Found(server.url, FILM), memory) { freed.countDown() }

  fun freedWithin(seconds: Long) = freed.await(seconds, TimeUnit.SECONDS)

  /** Reads and checks [bytes] from [from]. */
  fun read(from: Long, bytes: Long) {
    val into = ByteArray(64 * 1024)
    var p = from
    while (p < from + bytes) {
      val n = ahead.read(p, into, 0, minOf(into.size.toLong(), from + bytes - p).toInt())
      for (i in 0 until n) check(into[i] == byteAt(p + i)) { "wrong byte at ${p + i}" }
      p += n
    }
  }
}

var wrong = 0

fun report(name: String, good: Boolean, what: String) {
  if (!good) wrong++
  println("${if (good) "ok  " else "BUG "} $name: $what")
}

fun seconds(since: Long) = (System.nanoTime() - since) / 1e8.toLong() / 10.0

/**
 * Waits for a part like ExoPlayer does with an empty buffer: after an error it asks
 * again at once, then after 1 s, then after 2 s, and the next error stops the movie.
 */
fun patiently(film: Film, from: Long): IOException? {
  for (errors in 1..4) {
    try {
      film.read(from, CHUNK)
      return null
    } catch (e: IOException) {
      if (errors == 4) return e
      Thread.sleep((errors - 1) * 1000L)
    }
  }
  return null
}

fun outage(length: Long?) {
  val start = System.nanoTime()
  val server = Server { _, nth ->
    val gone = nth > 3 && (length == null || seconds(start) < length)
    if (gone) Server.Act.HANG_UP else Server.Act.SERVE
  }
  val film = Film(server)
  Thread.sleep(200)
  val error = patiently(film, 40 * CHUNK)
  if (length == null) println("     network never back: the movie stops after ${seconds(start)} s")
  else report("network gone for $length s", error == null, if (error == null) "plays on after ${seconds(start)} s" else "movie stopped after ${seconds(start)} s")
  film.ahead.close()
}

fun falseAlarm() {
  val server = Server { chunk, _ -> if (chunk == 0L) Server.Act.SLOW else Server.Act.BUSY_ERROR }
  val film = Film(server)
  val start = System.nanoTime()
  val error = runCatching { film.read(0, CHUNK) }.exceptionOrNull()
  report("this part arrives slowly, later ones fail", error == null, if (error == null) "played through" else "error after ${seconds(start)} s: ${error.message}")
  film.ahead.close()
}

fun held() {
  val tries = AtomicInteger()
  // Chunk 60 fails 4 times, then works. The rest is fine.
  val server = Server { chunk, _ -> if (chunk == 60L && tries.incrementAndGet() <= 4) Server.Act.HANG_UP else Server.Act.SERVE }
  val film = Film(server)
  film.read(0, 1000)
  val last = FILM / CHUNK
  check(60 < last)
  val start = System.nanoTime()
  film.read(60 * CHUNK, 1000)
  report("one part fails 4 times", seconds(start) < 1.0, "there after ${seconds(start)} s")
  film.ahead.close()
}

fun closing() {
  val server = Server { _, _ -> Server.Act.SILENT }
  val film = Film(server)
  Thread.sleep(500)
  val start = System.nanoTime()
  film.ahead.close()
  val quick = film.freedWithin(60)
  report("stopping a movie whose server is silent", quick && seconds(start) < 2, "memory back after ${seconds(start)} s")
}

fun rough(round: Int) {
  val random = Random(round)
  val server = Server { _, _ ->
    when (synchronized(random) { random.nextInt(12) }) {
      0 -> Server.Act.HANG_UP
      1 -> Server.Act.BUSY_ERROR
      else -> Server.Act.SERVE
    }
  }
  val film = Film(server)
  val own = Random(round + 1000)
  repeat(25) {
    val from = own.nextLong(FILM - 8 * CHUNK)
    var tries = 0
    while (true) {
      try {
        film.read(from, own.nextLong(6 * CHUNK))
        break
      } catch (e: IOException) {
        if (++tries > 20) throw e
      }
    }
  }
  film.ahead.close()
  check(film.freedWithin(10)) { "memory not given back" }
}

fun main(args: Array<String>) {
  outage(5)
  outage(10)
  outage(null)
  falseAlarm()
  held()
  closing()
  val rounds = args.firstOrNull()?.toInt() ?: 8
  val result = runCatching { (1..rounds).forEach(::rough) }
  report("$rounds rough films with jumps", result.isSuccess, result.exceptionOrNull()?.toString() ?: "every byte right")
  exitProcess(if (wrong > 0) 1 else 0)
}
