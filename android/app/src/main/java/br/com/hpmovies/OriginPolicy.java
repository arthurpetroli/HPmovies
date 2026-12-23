package br.com.hpmovies;

import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/** Only an origin is stored. Never persist media URLs, credentials or routes. */
final class OriginPolicy {
    private OriginPolicy() {}

    static String normalize(String input) throws IllegalArgumentException {
        String value = input == null ? "" : input.trim();
        if (value.length() == 0 || value.length() > 512) throw invalid();
        if (!value.contains("://")) value = "http://" + value;
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost();
            if (host == null || (!scheme.equals("http") && !scheme.equals("https"))
                    || uri.getRawUserInfo() != null || uri.getRawQuery() != null
                    || uri.getRawFragment() != null
                    || (uri.getRawPath() != null && !uri.getRawPath().isEmpty() && !uri.getRawPath().equals("/"))) {
                throw invalid();
            }
            host = host.toLowerCase(Locale.ROOT);
            if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
            if (scheme.equals("http") && !isPrivateHost(host)) throw invalid();
            int port = uri.getPort();
            if (port == -1) port = scheme.equals("https") ? 443 : 4000;
            if (port < 1 || port > 65535) throw invalid();
            String authority = host.contains(":") ? "[" + host + "]" : host;
            return scheme + "://" + authority + (scheme.equals("https") && port == 443 ? "" : ":" + port);
        } catch (URISyntaxException error) {
            throw invalid();
        }
    }

    static boolean isPrivateHost(String host) {
        if (host == null) return false;
        if (host.contains(":")) {
            String value = host.toLowerCase(Locale.ROOT);
            if (!value.matches("[0-9a-f:]+")) return false;
            try {
                byte[] bytes = InetAddress.getByName(value).getAddress();
                return bytes.length == 16 && ((bytes[0] & 0xfe) == 0xfc
                        || ((bytes[0] & 0xff) == 0xfe && (bytes[1] & 0xc0) == 0x80));
            } catch (Exception ignored) { return false; }
        }
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] bytes = new int[4];
        for (int index = 0; index < 4; index++) {
            if (!parts[index].matches("0|[1-9][0-9]{0,2}")) return false;
            bytes[index] = Integer.parseInt(parts[index]);
            if (bytes[index] > 255) return false;
        }
        return bytes[0] == 10 || (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)
                || (bytes[0] == 192 && bytes[1] == 168)
                || (bytes[0] == 169 && bytes[1] == 254);
    }

    static boolean sameOrigin(String origin, String url) {
        try {
            URI allowed = new URI(origin);
            URI target = new URI(url);
            return target.getRawUserInfo() == null && allowed.getScheme().equalsIgnoreCase(target.getScheme())
                    && allowed.getHost().equalsIgnoreCase(target.getHost())
                    && effectivePort(allowed) == effectivePort(target);
        } catch (Exception ignored) { return false; }
    }

    private static int effectivePort(URI uri) {
        return uri.getPort() == -1 ? ("https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80) : uri.getPort();
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Use o IP local do PC e a porta, como 192.168.1.10:4000, ou uma origem HTTPS sem caminho.");
    }
}
