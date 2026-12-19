package app.harbor;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.MulticastSocket;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Calls out for DLNA TVs and Rokus on the Wi-Fi (SSDP) and keeps what they say back. */
final class HarborCastSearch {
  static final class Found {
    final String from;
    final String text;

    Found(String from, String text) {
      this.from = from;
      this.text = text;
    }
  }

  private static final String[] TARGETS = {
    "urn:schemas-upnp-org:device:MediaRenderer:1",
    "urn:schemas-upnp-org:device:MediaRenderer:2",
    "urn:schemas-upnp-org:device:MediaRenderer:3",
    "urn:schemas-upnp-org:service:AVTransport:1",
    "urn:dial-multiscreen-org:service:dial:1",
    "ssdp:all",
    "roku:ecp",
  };
  private static final int BURSTS = 4;
  private static final int BURST_MS = 380;
  private static final int MOST = 400;

  private HarborCastSearch() {}

  /** Every address of this device, so it can leave itself out. */
  static List<String> own() {
    List<String> all = new ArrayList<>();
    for (NetworkInterface one : interfaces()) {
      for (InetAddress address : Collections.list(one.getInetAddresses()))
        all.add(address.getHostAddress());
    }
    return all;
  }

  private static List<NetworkInterface> interfaces() {
    try {
      return Collections.list(NetworkInterface.getNetworkInterfaces());
    } catch (IOException | NullPointerException none) {
      return Collections.emptyList();
    }
  }

  /** Takes all of `ms`, so never on the main thread. */
  static Collection<Found> search(int ms) throws IOException {
    return search(ms, new InetSocketAddress("239.255.255.250", 1900), false);
  }

  static Collection<Found> search(int ms, InetSocketAddress group, boolean loopback)
      throws IOException {
    Map<String, Found> found = new LinkedHashMap<>();
    List<MulticastSocket> sockets = new ArrayList<>();
    try {
      for (NetworkInterface one : interfaces()) open(one, loopback, sockets);
      if (sockets.isEmpty()) return found.values();
      long start = System.nanoTime();
      long end = start + ms * 1_000_000L;
      int sent = 0;
      byte[] room = new byte[4096];
      while (System.nanoTime() < end) {
        if (sent < BURSTS && System.nanoTime() >= start + sent * BURST_MS * 1_000_000L) {
          sent++;
          for (MulticastSocket socket : sockets) call(socket, group);
        }
        for (MulticastSocket socket : sockets) hear(socket, room, found);
      }
    } finally {
      for (MulticastSocket socket : sockets) socket.close();
    }
    return found.values();
  }

  private static void open(NetworkInterface one, boolean loopback, List<MulticastSocket> sockets) {
    try {
      if (!one.isUp() || one.isLoopback() != loopback || one.isPointToPoint()) return;
      for (InetAddress address : Collections.list(one.getInetAddresses())) {
        if (!(address instanceof Inet4Address) || !HarborLinkServer.isLocal(address)) continue;
        MulticastSocket socket = new MulticastSocket(new InetSocketAddress(address, 0));
        try {
          socket.setNetworkInterface(one);
          socket.setTimeToLive(4);
          socket.setSoTimeout(60);
          sockets.add(socket);
        } catch (IOException refused) {
          socket.close();
        }
      }
    } catch (IOException gone) {
      // This network went away meanwhile.
    }
  }

  private static void call(MulticastSocket socket, InetSocketAddress group) {
    for (String target : TARGETS) {
      byte[] text =
          ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: "
                  + target + "\r\nUSER-AGENT: Harbor/1.0 UPnP/1.0\r\n\r\n")
              .getBytes(StandardCharsets.US_ASCII);
      try {
        socket.send(new DatagramPacket(text, text.length, group));
      } catch (IOException lost) {
        // The next round asks again.
      }
    }
  }

  private static void hear(MulticastSocket socket, byte[] room, Map<String, Found> found) {
    try {
      while (true) {
        DatagramPacket packet = new DatagramPacket(room, room.length);
        socket.receive(packet);
        if (!HarborLinkServer.isLocal(packet.getAddress()) || found.size() >= MOST) continue;
        String text = new String(room, 0, packet.getLength(), StandardCharsets.UTF_8);
        Found one = new Found(packet.getAddress().getHostAddress(), useful(text));
        found.put(one.from + "\n" + one.text, one);
        // Leave the time to whoever is next; the rest waits in the socket.
        socket.setSoTimeout(1);
      }
    } catch (SocketTimeoutException silent) {
      // Nothing more for now.
    } catch (IOException gone) {
      // Closed, or the network went away.
    } finally {
      try {
        socket.setSoTimeout(60);
      } catch (IOException gone) {
        // Closed.
      }
    }
  }

  // The same answer comes many times, with only the date and the like different.
  private static String useful(String text) {
    StringBuilder kept = new StringBuilder();
    for (String line : text.split("\r?\n")) {
      String low = line.toLowerCase(Locale.ROOT);
      if (low.startsWith("location:") || low.startsWith("usn:") || low.startsWith("st:")
          || low.startsWith("nt:")) kept.append(line.trim()).append('\n');
    }
    return kept.toString();
  }
}
