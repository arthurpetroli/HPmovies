import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;

/** Personal APK signing using the Apache-2.0 apksig library, without SDK tools. */
public final class SignApk {
    public static void main(String[] arguments) throws Exception {
        if (arguments.length != 4) throw new IllegalArgumentException("key input output minSdk");
        KeyStore keys = KeyStore.getInstance(new File(arguments[0]), "android".toCharArray());
        PrivateKey key = (PrivateKey) keys.getKey("androiddebugkey", "android".toCharArray());
        X509Certificate certificate = (X509Certificate) keys.getCertificate("androiddebugkey");
        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder("HPmovies", key,
                Collections.singletonList(certificate)).build();
        new ApkSigner.Builder(Collections.singletonList(signer))
                .setInputApk(new File(arguments[1])).setOutputApk(new File(arguments[2]))
                .setMinSdkVersion(Integer.parseInt(arguments[3])).setV1SigningEnabled(true)
                .setV2SigningEnabled(true).setV3SigningEnabled(true).setV4SigningEnabled(false)
                .setAlignmentPreserved(true).setCreatedBy("HPmovies local open build")
                .build().sign();
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(arguments[2])).build().verify();
        if (!result.isVerified()) throw new IllegalStateException("APK verification failed: " + result.getErrors());
        if (!result.isVerifiedUsingV2Scheme()) throw new IllegalStateException("APK v2 signature missing");
        StringBuilder fingerprint = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded())) {
            fingerprint.append(String.format("%02x", value & 0xff));
        }
        System.out.println("APK verified: v1=" + result.isVerifiedUsingV1Scheme()
                + " v2=" + result.isVerifiedUsingV2Scheme() + " v3=" + result.isVerifiedUsingV3Scheme());
        System.out.println("Certificate SHA-256: " + fingerprint);
    }
}
