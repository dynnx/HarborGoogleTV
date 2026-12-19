package app.harbor;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedTrustManager;

/**
 * One open line to a Chromecast: messages in and out, and the beat that keeps it open, which the
 * page is too slow for while it is in the background. What is said is up to src/lib/tv-cast.
 */
final class HarborCastChannel {
  interface Ears {
    void heard(String namespace, String from, String payload);

    void closed(String why);
  }

  private static final String BEAT = "urn:x-cast:com.google.cast.tp.heartbeat";
  private static final String SENDER = "sender-0";
  private static final String PLATFORM = "receiver-0";
  private static final int MAX_MESSAGE = 1 << 20;

  private final SSLSocket socket;
  private final Ears ears;
  private final long beatMs;
  private volatile long lastHeard = System.nanoTime();
  private volatile boolean quiet = false;
  private volatile String why = "ended";

  private HarborCastChannel(SSLSocket socket, Ears ears, long beatMs) {
    this.socket = socket;
    this.ears = ears;
    this.beatMs = beatMs;
  }

  /** Waits for the line to open, so never on the main thread. */
  static HarborCastChannel open(String host, int port, int ms, long beatMs, Ears ears)
      throws IOException {
    InetAddress address = HarborCastWire.home(host);
    Socket plain = new Socket();
    SSLSocket secure;
    try {
      plain.connect(new InetSocketAddress(address, port), ms);
      plain.setTcpNoDelay(true);
      plain.setKeepAlive(true);
      plain.setSoTimeout(ms);
      SSLContext tls = SSLContext.getInstance("TLS");
      tls.init(null, new TrustManager[] {new OwnCertificate()}, null);
      secure = (SSLSocket) tls.getSocketFactory().createSocket(plain, host, port, true);
      secure.startHandshake();
      secure.setSoTimeout(0);
    } catch (GeneralSecurityException broken) {
      plain.close();
      throw new IOException(broken);
    } catch (IOException failed) {
      plain.close();
      throw failed;
    }
    HarborCastChannel line = new HarborCastChannel(secure, ears, beatMs);
    start("harbor-cast-hear", line::listen);
    start("harbor-cast-beat", line::beat);
    return line;
  }

  private static void start(String name, Runnable work) {
    Thread thread = new Thread(work, name);
    thread.setDaemon(true);
    thread.start();
  }

  void send(String namespace, String to, String payload) throws IOException {
    byte[] message = write(SENDER, to, namespace, payload);
    synchronized (socket) {
      socket.getOutputStream().write(message);
      socket.getOutputStream().flush();
    }
  }

  /** Hangs up without a word to the page. */
  void close() {
    quiet = true;
    hangUp();
  }

  private void hangUp() {
    try {
      socket.close();
    } catch (IOException ignored) {
      // Already gone.
    }
  }

  private void beat() {
    try {
      while (!socket.isClosed()) {
        send(BEAT, PLATFORM, "{\"type\":\"PING\"}");
        Thread.sleep(beatMs);
        if ((System.nanoTime() - lastHeard) / 1_000_000L > beatMs * 4) {
          why = "silent";
          hangUp();
        }
      }
    } catch (IOException gone) {
      hangUp();
    } catch (InterruptedException stopped) {
      Thread.currentThread().interrupt();
    }
  }

  private void listen() {
    try {
      DataInputStream in = new DataInputStream(socket.getInputStream());
      while (true) {
        int length = in.readInt();
        if (length < 0 || length > MAX_MESSAGE) throw new IOException("too long");
        byte[] body = new byte[length];
        in.readFully(body);
        lastHeard = System.nanoTime();
        String[] message = read(body);
        if (message == null) continue;
        if (BEAT.equals(message[2])) {
          if (message[3].contains("PING")) send(BEAT, message[0], "{\"type\":\"PONG\"}");
        } else ears.heard(message[2], message[0], message[3]);
      }
    } catch (IOException | RuntimeException gone) {
      hangUp();
    }
    if (!quiet) ears.closed(why);
  }

  /** A CastMessage of text: version 0, from, to, namespace, kind 0, text; its length in front. */
  static byte[] write(String from, String to, String namespace, String payload) {
    ByteArrayOutputStream body = new ByteArrayOutputStream();
    body.write(0x08);
    body.write(0);
    text(body, 2, from);
    text(body, 3, to);
    text(body, 4, namespace);
    body.write(0x28);
    body.write(0);
    text(body, 6, payload);
    byte[] bytes = body.toByteArray();
    byte[] framed = new byte[bytes.length + 4];
    for (int i = 0; i < 4; i++) framed[i] = (byte) (bytes.length >>> (24 - 8 * i));
    System.arraycopy(bytes, 0, framed, 4, bytes.length);
    return framed;
  }

  private static void text(ByteArrayOutputStream out, int field, String value) {
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    out.write(field << 3 | 2);
    int left = bytes.length;
    while (left >= 0x80) {
      out.write((left & 0x7f) | 0x80);
      left >>>= 7;
    }
    out.write(left);
    out.write(bytes, 0, bytes.length);
  }

  /** From, to, namespace and text of a message, or null when it makes no sense. */
  static String[] read(byte[] body) {
    String[] fields = {"", "", "", ""};
    int[] at = {0};
    while (at[0] < body.length) {
      long key = varint(body, at);
      if (key < 0) return null;
      int field = (int) (key >>> 3);
      int kind = (int) (key & 7);
      if (kind == 0) {
        if (varint(body, at) < 0) return null;
      } else if (kind == 2) {
        long length = varint(body, at);
        if (length < 0 || length > body.length - at[0]) return null;
        int slot = field == 6 ? 3 : field - 2;
        if (field >= 2 && field <= 6 && field != 5)
          fields[slot] = new String(body, at[0], (int) length, StandardCharsets.UTF_8);
        at[0] += (int) length;
      } else if (kind == 1 || kind == 5) {
        at[0] += kind == 1 ? 8 : 4;
      } else return null;
    }
    return fields;
  }

  private static long varint(byte[] body, int[] at) {
    long value = 0;
    for (int shift = 0; shift < 63; shift += 7) {
      if (at[0] >= body.length) return -1;
      byte one = body[at[0]++];
      value |= (long) (one & 0x7f) << shift;
      if (one >= 0) return value;
    }
    return -1;
  }

  /**
   * A Chromecast shows a certificate it made itself, so there is nobody to ask about it; every app
   * that casts takes it as it is. It counts for this one line only, and that one can only lead to an
   * address in the home ({@link HarborCastWire#home}).
   */
  private static final class OwnCertificate extends X509ExtendedTrustManager {
    @Override
    public void checkClientTrusted(X509Certificate[] chain, String type) {}

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String type) {}

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String type, Socket socket) {}

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String type, Socket socket) {}

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String type, SSLEngine engine) {}

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String type, SSLEngine engine) {}

    @Override
    public X509Certificate[] getAcceptedIssuers() {
      return new X509Certificate[0];
    }
  }
}
