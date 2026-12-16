package app.harbor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * The HTTP door an iPhone running Harbor knocks on. It reads one request per
 * connection, hands it to the page and writes back what the page answers; what a
 * request may do is decided there (src/lib/tv-link). Plain Java without Android
 * classes, so it also runs on a computer for checking.
 */
public final class HarborLinkServer {
  public static final class Request {
    public final long id;
    public final String method;
    public final String path;
    public final String query;
    public final String authorization;
    public final String body;

    Request(long id, String method, String path, String query, String authorization, String body) {
      this.id = id;
      this.method = method;
      this.path = path;
      this.query = query;
      this.authorization = authorization;
      this.body = body;
    }
  }

  public interface Handler {
    void handle(Request request);
  }

  private static final class Answer {
    int status = 504;
    String body = "{\"error\":\"timeout\"}";
    boolean ready;
  }

  private static final int MAX_HEAD = 16 * 1024;
  private static final int MAX_BODY = 128 * 1024;
  // Keeping choices in sync takes more room than a command.
  private static final int MAX_LARGE_BODY = 512 * 1024;
  private static final int MAX_CONNECTIONS = 24;
  private static final int READ_TIMEOUT_MS = 10_000;
  // Installing extensions takes longest; the phone waits three minutes for it.
  private static final long ANSWER_TIMEOUT_MS = 180_000;

  private final Handler handler;
  private final AtomicLong ids = new AtomicLong();
  private final Map<Long, Answer> waiting = new ConcurrentHashMap<>();
  private final ThreadPoolExecutor pool =
      new ThreadPoolExecutor(
          0, MAX_CONNECTIONS, 20, TimeUnit.SECONDS, new SynchronousQueue<>(), HarborLinkServer::thread);
  private ServerSocket socket;

  public HarborLinkServer(Handler handler) {
    this.handler = handler;
  }

  private static Thread thread(Runnable work) {
    Thread t = new Thread(work, "harbor-link");
    t.setDaemon(true);
    return t;
  }

  /** Listens on the port a paired phone remembers, or on a free one, and returns it. */
  public synchronized int start(int preferredPort) throws IOException {
    ServerSocket open = null;
    if (preferredPort > 0 && preferredPort < 65536) {
      open = new ServerSocket();
      open.setReuseAddress(true);
      try {
        open.bind(new InetSocketAddress(preferredPort));
      } catch (IOException taken) {
        open.close();
        open = null;
      }
    }
    if (open == null) {
      open = new ServerSocket();
      open.setReuseAddress(true);
      open.bind(new InetSocketAddress(0));
    }
    socket = open;
    final ServerSocket listening = open;
    thread(() -> accept(listening)).start();
    return open.getLocalPort();
  }

  public synchronized void stop() {
    if (socket != null) {
      try {
        socket.close();
      } catch (IOException ignored) {
        // Already gone.
      }
      socket = null;
    }
    pool.shutdownNow();
    for (long id : waiting.keySet()) answer(id, 503, "{\"error\":\"off\"}");
  }

  public void answer(long id, int status, String body) {
    Answer answer = waiting.get(id);
    if (answer == null) return;
    synchronized (answer) {
      if (answer.ready) return;
      answer.status = status;
      answer.body = body;
      answer.ready = true;
      answer.notifyAll();
    }
  }

  private void accept(ServerSocket listening) {
    while (!listening.isClosed()) {
      Socket client = null;
      try {
        client = listening.accept();
        // Only the home network; a television is never meant to be reached from outside it.
        if (!isLocal(client.getInetAddress())) {
          client.close();
          continue;
        }
        final Socket one = client;
        pool.execute(() -> serve(one));
      } catch (IOException closed) {
        if (listening.isClosed()) return;
      } catch (RuntimeException busy) {
        close(client);
      }
    }
  }

  static boolean isLocal(InetAddress address) {
    return address.isLoopbackAddress() || address.isSiteLocalAddress() || address.isLinkLocalAddress()
        // IPv6 addresses for home use (fc00::/7).
        || (address.getAddress().length == 16 && (address.getAddress()[0] & 0xfe) == 0xfc);
  }

  private static void close(Socket client) {
    if (client == null) return;
    try {
      client.close();
    } catch (IOException ignored) {
      // Already gone.
    }
  }

  private void serve(Socket client) {
    try {
      client.setSoTimeout(READ_TIMEOUT_MS);
      client.setTcpNoDelay(true);
      respond(client.getInputStream(), client.getOutputStream());
    } catch (IOException gone) {
      // The phone hung up, or only wanted to see where the service lives.
    } finally {
      close(client);
    }
  }

  private void respond(InputStream in, OutputStream out) throws IOException {
    String head = readHead(in);
    if (head == null) return;
    String[] lines = head.split("\r\n");
    String[] first = lines[0].split(" ");
    if (first.length != 3 || !first[2].startsWith("HTTP/1.")) {
      write(out, 400, "{\"error\":\"bad-request\"}");
      return;
    }
    Map<String, String> headers = new HashMap<>();
    for (int i = 1; i < lines.length; i++) {
      int colon = lines[i].indexOf(':');
      if (colon > 0) {
        headers.put(
            lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT),
            lines[i].substring(colon + 1).trim());
      }
    }
    // Browsers send Origin with anything a web page makes them post; the iPhone app never does.
    if (headers.containsKey("origin")) {
      write(out, 403, "{\"error\":\"forbidden\"}");
      return;
    }
    String method = first[0];
    String body = "";
    if (method.equals("POST")) {
      String type = headers.get("content-type");
      if (type == null || !type.toLowerCase(Locale.ROOT).startsWith("application/json")) {
        write(out, 415, "{\"error\":\"send-json\"}");
        return;
      }
      int length;
      try {
        length = Integer.parseInt(headers.getOrDefault("content-length", ""));
      } catch (NumberFormatException missing) {
        write(out, 411, "{\"error\":\"length\"}");
        return;
      }
      String path = first[1].split("\\?")[0];
      boolean large = path.equals("/remote/v1/sync") || path.equals("/remote/v1/vault");
      if (length < 0 || length > (large ? MAX_LARGE_BODY : MAX_BODY)) {
        write(out, 413, "{\"error\":\"too-large\"}");
        return;
      }
      byte[] bytes = new byte[length];
      int read = 0;
      while (read < length) {
        int n = in.read(bytes, read, length - read);
        if (n < 0) return;
        read += n;
      }
      body = new String(bytes, StandardCharsets.UTF_8);
    } else if (!method.equals("GET")) {
      write(out, 405, "{\"error\":\"method\"}");
      return;
    }

    int mark = first[1].indexOf('?');
    String path = mark < 0 ? first[1] : first[1].substring(0, mark);
    String query = mark < 0 ? "" : first[1].substring(mark + 1);
    long id = ids.incrementAndGet();
    Answer answer = new Answer();
    waiting.put(id, answer);
    try {
      handler.handle(
          new Request(id, method, path, query, headers.getOrDefault("authorization", ""), body));
      long until = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(ANSWER_TIMEOUT_MS);
      synchronized (answer) {
        while (!answer.ready) {
          long left = TimeUnit.NANOSECONDS.toMillis(until - System.nanoTime());
          if (left <= 0) break;
          answer.wait(left);
        }
      }
    } catch (InterruptedException stopping) {
      Thread.currentThread().interrupt();
      return;
    } finally {
      waiting.remove(id);
    }
    write(out, answer.status, answer.body);
  }

  /** Everything up to the empty line, or null when the connection ended first. */
  private static String readHead(InputStream in) throws IOException {
    ByteArrayOutputStream head = new ByteArrayOutputStream(512);
    int matched = 0;
    while (head.size() < MAX_HEAD) {
      int b = in.read();
      if (b < 0) return null;
      head.write(b);
      boolean expected = matched % 2 == 0 ? b == '\r' : b == '\n';
      matched = expected ? matched + 1 : b == '\r' ? 1 : 0;
      if (matched == 4) return head.toString("ISO-8859-1").trim();
    }
    return null;
  }

  private static void write(OutputStream out, int status, String body) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    String head =
        "HTTP/1.1 " + status + " " + (status < 400 ? "OK" : "Error") + "\r\n"
            + "Content-Type: application/json; charset=utf-8\r\n"
            + "Content-Length: " + bytes.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + "Connection: close\r\n\r\n";
    out.write(head.getBytes(StandardCharsets.ISO_8859_1));
    out.write(bytes);
    out.flush();
  }
}
