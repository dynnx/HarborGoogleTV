package app.harbor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NoRouteToHostException;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.SSLException;

/**
 * Plain requests for casting (src/lib/tv-cast): to a Roku or DLNA TV at a home address, and one
 * look at what a stream's server answers. A plain socket, because the app allows no unencrypted
 * web requests and these TVs speak nothing else.
 */
final class HarborCastWire {
  static final class Reply {
    final int status;
    final String type;
    final String body;
    final String location;

    Reply(int status, String type, String body, String location) {
      this.status = status;
      this.type = type;
      this.body = body;
      this.location = location;
    }
  }

  private static final int MAX_REPLY = 512 * 1024;
  private static final int MAX_HEAD = 64 * 1024;
  private static final int CONNECT_MS = 4000;
  private static final Pattern HOME_URL =
      Pattern.compile("http://([0-9.]+)(?::([0-9]{1,5}))?(/[\\x21-\\x7e]*)?");
  // What a Chromecast calls itself, as it is the TV that will ask for the stream.
  private static final String AGENT =
      "Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0 Safari/537.36 CrKey/1.56";

  private HarborCastWire() {}

  /** A written address in the home, never a name: that would be looked up, and could lead anywhere. */
  static InetAddress home(String host) throws IOException {
    if (!host.matches("[0-9.]+|[0-9a-fA-F:.]*:[0-9a-fA-F:.]*(%[A-Za-z0-9_.-]+)?"))
      throw new IOException("host");
    InetAddress address = InetAddress.getByName(host);
    if (!HarborLinkServer.isLocal(address)) throw new IOException("not at home");
    return address;
  }

  /** Asks a TV in the home. Waits for the answer, so never on the main thread. */
  static Reply ask(String method, String url, Map<String, String> headers, String body, int ms)
      throws IOException {
    Matcher parts = HOME_URL.matcher(url);
    if (!parts.matches() || !method.matches("GET|POST")) throw new IOException("address");
    InetAddress address = home(parts.group(1));
    int port = parts.group(2) == null ? 80 : Integer.parseInt(parts.group(2));
    String path = parts.group(3) == null ? "/" : parts.group(3);
    byte[] sent = body.getBytes(StandardCharsets.UTF_8);

    StringBuilder head = new StringBuilder();
    head.append(method).append(' ').append(path).append(" HTTP/1.1\r\n");
    head.append("Host: ").append(parts.group(1)).append(':').append(port).append("\r\n");
    for (Map.Entry<String, String> one : headers.entrySet()) {
      if (!one.getKey().matches("[A-Za-z-]+") || !one.getValue().matches("[\\x20-\\x7e]*"))
        throw new IOException("header");
      head.append(one.getKey()).append(": ").append(one.getValue()).append("\r\n");
    }
    if (method.equals("POST"))
      head.append("Content-Length: ").append(sent.length).append("\r\n");
    head.append("Connection: close\r\n\r\n");
    return exchange(new InetSocketAddress(address, port), head.toString(), sent, ms, true);
  }

  /** What the stream's server says to a request without any extra headers, as a TV will send it. */
  static Reply probe(String url, int ms) throws IOException {
    long until = System.nanoTime() + ms * 1_000_000L;
    String at = url;
    for (int hop = 0; hop < 6; hop++) {
      URL to = new URL(at);
      int left = (int) ((until - System.nanoTime()) / 1_000_000L);
      if (left <= 0) throw new SocketTimeoutException();
      Reply reply = to.getProtocol().equals("https") ? secure(to, left) : plain(to, left);
      if (reply.status / 100 != 3 || reply.location == null) return reply;
      at = new URL(to, reply.location).toString();
      if (!at.startsWith("http://") && !at.startsWith("https://")) return reply;
    }
    throw new IOException("redirects");
  }

  private static Reply secure(URL to, int ms) throws IOException {
    HttpURLConnection link = (HttpURLConnection) to.openConnection();
    try {
      link.setInstanceFollowRedirects(false);
      link.setUseCaches(false);
      link.setConnectTimeout(ms);
      link.setReadTimeout(ms);
      link.setRequestProperty("User-Agent", AGENT);
      link.setRequestProperty("Range", "bytes=0-0");
      link.setRequestProperty("Accept-Encoding", "identity");
      int status = link.getResponseCode();
      return new Reply(status, link.getContentType(), "", link.getHeaderField("Location"));
    } finally {
      link.disconnect();
    }
  }

  private static Reply plain(URL to, int ms) throws IOException {
    if (!to.getProtocol().equals("http")) throw new IOException("address");
    String path = to.getFile().isEmpty() ? "/" : to.getFile();
    String host = to.getHost() + (to.getPort() < 0 ? "" : ":" + to.getPort());
    if (!path.matches("/[\\x21-\\x7e]*") && !path.matches("\\?[\\x21-\\x7e]*"))
      throw new IOException("address");
    String name = to.getHost().replaceAll("^\\[|\\]$", "");
    int port = to.getPort() < 0 ? 80 : to.getPort();
    String head =
        "GET " + (path.startsWith("/") ? path : "/" + path) + " HTTP/1.1\r\nHost: " + host
            + "\r\nUser-Agent: " + AGENT
            + "\r\nAccept: */*\r\nRange: bytes=0-0\r\nConnection: close\r\n\r\n";
    return exchange(
        new InetSocketAddress(InetAddress.getByName(name), port), head, new byte[0], ms, false);
  }

  private static Reply exchange(
      InetSocketAddress to, String head, byte[] body, int ms, boolean whole) throws IOException {
    long until = System.nanoTime() + ms * 1_000_000L;
    try (Socket socket = new Socket()) {
      socket.setTcpNoDelay(true);
      socket.connect(to, Math.min(ms, CONNECT_MS));
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      out.write(head.getBytes(StandardCharsets.US_ASCII));
      out.write(body);
      socket.getOutputStream().write(out.toByteArray());
      socket.getOutputStream().flush();
      return read(socket, until, whole);
    }
  }

  private static Reply read(Socket socket, long until, boolean whole) throws IOException {
    InputStream in = socket.getInputStream();
    ByteArrayOutputStream read = new ByteArrayOutputStream();
    byte[] part = new byte[8192];
    String head = null;
    int bodyAt = 0;
    int length = -1;
    boolean chunked = false;
    while (true) {
      if (head != null) {
        if (!whole || (length >= 0 && read.size() >= bodyAt + length)) break;
        if (chunked && unchunk(read.toByteArray(), bodyAt) != null) break;
      }
      int left = (int) ((until - System.nanoTime()) / 1_000_000L);
      if (left <= 0) throw new SocketTimeoutException();
      socket.setSoTimeout(left);
      int got = in.read(part);
      if (got < 0) break;
      read.write(part, 0, got);
      if (read.size() > (head == null ? MAX_HEAD : MAX_REPLY)) throw new IOException("too long");
      if (head == null) {
        String text = new String(read.toByteArray(), StandardCharsets.ISO_8859_1);
        int end = text.indexOf("\r\n\r\n");
        if (end < 0) continue;
        head = text.substring(0, end);
        bodyAt = end + 4;
        String size = header(head, "content-length");
        if (size != null && size.matches("[0-9]{1,9}")) length = Integer.parseInt(size);
        String coding = header(head, "transfer-encoding");
        chunked = coding != null && coding.toLowerCase(Locale.ROOT).contains("chunked");
        if (chunked) length = -1;
      }
    }
    if (head == null || !head.matches("(?s)HTTP/1\\.[01] \\d{3}.*")) throw new IOException("no answer");
    byte[] all = read.toByteArray();
    byte[] body = chunked ? unchunk(all, bodyAt) : null;
    String text = "";
    if (body != null) text = new String(body, StandardCharsets.UTF_8);
    else if (whole) {
      int end = length < 0 ? all.length : Math.min(all.length, bodyAt + length);
      text = new String(all, bodyAt, end - bodyAt, StandardCharsets.UTF_8);
    }
    int status = Integer.parseInt(head.substring(9, 12));
    return new Reply(status, header(head, "content-type"), text, header(head, "location"));
  }

  /** The body sent in pieces, or null while its last piece is still on the way. */
  private static byte[] unchunk(byte[] all, int from) throws IOException {
    ByteArrayOutputStream body = new ByteArrayOutputStream();
    int at = from;
    while (true) {
      int end = at;
      while (end + 1 < all.length && !(all[end] == '\r' && all[end + 1] == '\n')) end++;
      if (end + 1 >= all.length) return null;
      String size = new String(all, at, end - at, StandardCharsets.US_ASCII).split(";")[0].trim();
      if (!size.matches("[0-9a-fA-F]{1,6}")) throw new IOException("pieces");
      int length = Integer.parseInt(size, 16);
      if (length == 0) return body.toByteArray();
      if (end + 2 + length + 2 > all.length) return null;
      body.write(all, end + 2, length);
      at = end + 2 + length + 2;
    }
  }

  private static String header(String head, String name) {
    for (String line : head.split("\r\n")) {
      int colon = line.indexOf(':');
      if (colon > 0 && line.substring(0, colon).trim().equalsIgnoreCase(name))
        return line.substring(colon + 1).trim();
    }
    return null;
  }

  /** Why a TV could not be reached, in the one word the page has a sentence for. */
  static String why(Throwable error) {
    if (error instanceof SSLException) return "tls";
    if (error instanceof SocketTimeoutException
        || error instanceof NoRouteToHostException
        || error instanceof UnknownHostException) return "unreachable";
    if (error instanceof ConnectException) {
      String said = String.valueOf(error.getMessage()).toLowerCase(Locale.ROOT);
      return said.contains("refused") ? "refused" : "unreachable";
    }
    return "dropped";
  }
}
