package app.harbor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Asks another Harbor on the Wi-Fi for the page, which can't do it alone: it would say where it
 * comes from, and every Harbor turns web pages away. Talks through a plain socket because the app
 * allows no unencrypted web requests (res/xml/network_security_config.xml), and only to this one
 * protocol at a home address.
 */
final class HarborLinkClient {
  static final class Reply {
    final int status;
    final String body;

    Reply(int status, String body) {
      this.status = status;
      this.body = body;
    }
  }

  // What another Harbor answers to a code or a title fits many times over.
  private static final int MAX_REPLY = 64 * 1024;
  private static final int CONNECT_MS = 5000;

  private HarborLinkClient() {}

  /** Waits for the answer, so never on the main thread. */
  static Reply ask(
      String host, int port, String method, String path, String token, String body, int ms)
      throws IOException {
    // Only a written address: a name would be looked up, and could lead anywhere.
    if (!host.matches("[0-9.]+|[0-9a-fA-F:.]*:[0-9a-fA-F:.]*")) throw new IOException("host");
    InetAddress address = InetAddress.getByName(host);
    if (!HarborLinkServer.isLocal(address)) throw new IOException("not at home");
    if (!path.matches("/remote/v1/[\\x21-\\x7e]+") || !method.matches("GET|POST"))
      throw new IOException("path");
    if (!token.matches("[\\x21-\\x7e]*")) throw new IOException("token");

    byte[] sent = method.equals("POST") ? body.getBytes(StandardCharsets.UTF_8) : new byte[0];
    StringBuilder head = new StringBuilder();
    head.append(method).append(' ').append(path).append(" HTTP/1.1\r\n");
    head.append("Host: ").append(host.indexOf(':') < 0 ? host : "[" + host + "]");
    head.append(':').append(port).append("\r\n");
    if (!token.isEmpty()) head.append("Authorization: Bearer ").append(token).append("\r\n");
    if (method.equals("POST")) {
      head.append("Content-Type: application/json\r\n");
      head.append("Content-Length: ").append(sent.length).append("\r\n");
    }
    head.append("Connection: close\r\n\r\n");

    long until = System.nanoTime() + ms * 1_000_000L;
    try (Socket socket = new Socket()) {
      socket.setTcpNoDelay(true);
      socket.connect(new InetSocketAddress(address, port), Math.min(ms, CONNECT_MS));
      ByteArrayOutputStream whole = new ByteArrayOutputStream();
      whole.write(head.toString().getBytes(StandardCharsets.US_ASCII));
      whole.write(sent);
      socket.getOutputStream().write(whole.toByteArray());
      socket.getOutputStream().flush();
      return read(socket, until);
    }
  }

  private static Reply read(Socket socket, long until) throws IOException {
    InputStream in = socket.getInputStream();
    ByteArrayOutputStream read = new ByteArrayOutputStream();
    byte[] part = new byte[8192];
    int bodyAt = -1;
    int length = -1;
    while (bodyAt < 0 || length < 0 || read.size() < bodyAt + length) {
      long left = (until - System.nanoTime()) / 1_000_000L;
      if (left <= 0) throw new IOException("too slow");
      socket.setSoTimeout((int) left);
      int got = in.read(part);
      if (got < 0) break;
      read.write(part, 0, got);
      if (read.size() > MAX_REPLY) throw new IOException("too long");
      if (bodyAt < 0) {
        String text = new String(read.toByteArray(), StandardCharsets.ISO_8859_1);
        int end = text.indexOf("\r\n\r\n");
        if (end >= 0) {
          bodyAt = end + 4;
          length = lengthOf(text.substring(0, end));
        }
      }
    }
    if (bodyAt < 0) throw new IOException("no answer");
    byte[] all = read.toByteArray();
    int end = length < 0 ? all.length : Math.min(all.length, bodyAt + length);
    String first = new String(all, 0, bodyAt, StandardCharsets.ISO_8859_1).split("\r\n", 2)[0];
    if (!first.matches("HTTP/1\\.[01] \\d{3}.*")) throw new IOException("not a Harbor");
    int status = Integer.parseInt(first.substring(9, 12));
    return new Reply(status, new String(all, bodyAt, end - bodyAt, StandardCharsets.UTF_8));
  }

  private static int lengthOf(String head) throws IOException {
    for (String line : head.split("\r\n")) {
      if (!line.toLowerCase(Locale.ROOT).startsWith("content-length:")) continue;
      try {
        return Integer.parseInt(line.substring(15).trim());
      } catch (NumberFormatException broken) {
        throw new IOException("length");
      }
    }
    return -1;
  }
}
