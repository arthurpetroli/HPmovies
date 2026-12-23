package br.com.hpmovies;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/** A broadcast only advertises a port; the UDP source supplies the host. */
final class ServerDiscovery {
    private static final int DISCOVERY_PORT = 39741;
    private volatile DatagramSocket activeSocket;

    void cancel() {
        DatagramSocket socket = activeSocket;
        if (socket != null) socket.close();
    }

    Set<String> find() throws Exception {
        LinkedHashSet<String> origins = new LinkedHashSet<>();
        String nonce = UUID.randomUUID().toString();
        byte[] message = new JSONObject().put("type", "hpmovies-discover")
                .put("version", 1).put("nonce", nonce).toString().getBytes(StandardCharsets.UTF_8);
        LinkedHashSet<InetAddress> targets = new LinkedHashSet<>();
        targets.add(InetAddress.getByName("255.255.255.255"));
        for (NetworkInterface network : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!network.isUp() || network.isLoopback()) continue;
            for (InterfaceAddress address : network.getInterfaceAddresses()) {
                if (address.getBroadcast() != null) targets.add(address.getBroadcast());
            }
        }
        try (DatagramSocket socket = new DatagramSocket()) {
            activeSocket = socket;
            socket.setBroadcast(true);
            socket.setSoTimeout(350);
            long deadline = System.nanoTime() + 3_200_000_000L;
            long nextBroadcast = 0;
            while (!Thread.currentThread().isInterrupted() && System.nanoTime() < deadline) {
                if (System.nanoTime() >= nextBroadcast) {
                    for (InetAddress target : targets) {
                        try { socket.send(new DatagramPacket(message, message.length, target, DISCOVERY_PORT)); }
                        catch (Exception ignored) { /* Other interfaces may still reach the PC. */ }
                    }
                    nextBroadcast = System.nanoTime() + 1_000_000_000L;
                }
                DatagramPacket response = new DatagramPacket(new byte[1024], 1024);
                try {
                    socket.receive(response);
                    if (!(response.getAddress() instanceof Inet4Address)
                            || !OriginPolicy.isPrivateHost(response.getAddress().getHostAddress())) continue;
                    JSONObject payload = new JSONObject(new String(response.getData(), 0, response.getLength(), StandardCharsets.UTF_8));
                    int port = payload.optInt("port", 0);
                    if (!"hpmovies-server".equals(payload.optString("type"))
                            || payload.optInt("version") != 1 || !nonce.equals(payload.optString("nonce"))
                            || port < 1 || port > 65535) continue;
                    origins.add("http://" + response.getAddress().getHostAddress() + ":" + port);
                    if (origins.size() >= 8) break;
                } catch (SocketTimeoutException ignored) {
                    // A bounded receive lets cancellation and rebroadcast run promptly.
                } catch (org.json.JSONException ignored) {
                    // Ignore unrelated local UDP traffic.
                }
            }
        } finally { activeSocket = null; }
        return origins;
    }

    boolean verify(String origin) {
        HttpURLConnection connection = null;
        try {
            if (Thread.currentThread().isInterrupted()) return false;
            connection = (HttpURLConnection) new URL(origin + "/api/app-info").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(2200);
            connection.setReadTimeout(2200);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "HPmoviesAndroid/1");
            long deadline = System.nanoTime() + 4_400_000_000L;
            if (connection.getResponseCode() != 200) return false;
            try (InputStream stream = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[512];
                int size;
                while ((size = stream.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted() || System.nanoTime() >= deadline
                            || bytes.size() + size > 4096) return false;
                    bytes.write(buffer, 0, size);
                }
                JSONObject payload = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
                return "hpmovies".equals(payload.optString("app")) && payload.optInt("protocol") == 1;
            }
        } catch (Exception ignored) { return false; }
        finally { if (connection != null) connection.disconnect(); }
    }
}
