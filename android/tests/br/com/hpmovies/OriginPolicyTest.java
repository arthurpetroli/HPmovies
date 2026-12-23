package br.com.hpmovies;

/** JVM tests without Android/JUnit dependencies; run with assertions enabled. */
public final class OriginPolicyTest {
    private static int checks;

    private static void expect(boolean condition) {
        checks++;
        if (!condition) throw new AssertionError("Origin policy check " + checks + " failed");
    }

    private static void rejects(String origin) {
        boolean rejected = false;
        try { OriginPolicy.normalize(origin); }
        catch (IllegalArgumentException expected) { rejected = true; }
        expect(rejected);
    }

    public static void main(String[] args) {
        expect(OriginPolicy.normalize("192.168.1.10").equals("http://192.168.1.10:4000"));
        expect(OriginPolicy.normalize(" 10.0.2.2:4173 ").equals("http://10.0.2.2:4173"));
        expect(OriginPolicy.normalize("http://172.16.0.2:4000/").equals("http://172.16.0.2:4000"));
        expect(OriginPolicy.normalize("https://HPmovies.example/").equals("https://hpmovies.example"));
        expect(OriginPolicy.normalize("https://example.com:443").equals("https://example.com"));
        expect(OriginPolicy.normalize("http://[fd00::12]:4000/").equals("http://[fd00::12]:4000"));
        expect(OriginPolicy.sameOrigin("http://192.168.1.2:4000", "http://192.168.1.2:4000/watch/1"));
        expect(OriginPolicy.sameOrigin("https://example.com", "https://example.com:443/watch/1"));
        expect(!OriginPolicy.sameOrigin("http://192.168.1.2:4000", "http://192.168.1.2:4001/"));
        expect(!OriginPolicy.sameOrigin("http://192.168.1.2:4000", "http://192.168.1.2.attacker.example:4000/"));
        expect(!OriginPolicy.sameOrigin("https://example.com", "https://example.com@evil.example/"));
        expect(!OriginPolicy.sameOrigin("https://example.com", "javascript:alert(1)"));
        rejects("");
        rejects("https://user:password@example.com/");
        rejects("192.168.1.2:4000/?token=private");
        rejects("192.168.1.2:4000/#private");
        rejects("192.168.1.2:4000/watch/1");
        rejects("192.168.1.2:65536");
        rejects("192.168.1.2:0");
        rejects("http://example.com:4000");
        rejects("http://8.8.8.8:4000");
        rejects("http://127.0.0.1:4000");
        rejects("http://192.168.001.10:4000");
        rejects("http://192.168.1.999:4000");
        rejects("http://172.32.1.2:4000");
        rejects("file:///etc/passwd");
        rejects("javascript://192.168.1.2/");
        rejects("http://[2001:db8::1]:4000");
        System.out.println("OriginPolicy: " + checks + " checks passed.");
    }
}
