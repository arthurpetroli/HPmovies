package br.com.hpmovies;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.text.InputType;
import android.view.Gravity;
import android.view.DisplayCutout;
import android.view.KeyEvent;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** Universal mobile/TV shell. All application data and media stay on the PC. */
public final class MainActivity extends Activity {
    private static final int BACKGROUND = Color.rgb(11, 13, 15);
    private static final int SURFACE = Color.rgb(23, 26, 30);
    private static final int TEXT = Color.rgb(241, 243, 245);
    private static final int MUTED = Color.rgb(164, 168, 175);
    private static final int ACCENT = Color.rgb(88, 224, 188);

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ServerDiscovery discovery = new ServerDiscovery();
    private SharedPreferences preferences;
    private FrameLayout root;
    private View connectionView;
    private EditText addressField;
    private TextView statusView;
    private Button searchButton;
    private ProgressBar progress;
    private WebView webView;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private String origin;
    private int generation;
    private Future<?> connectionTask;
    private boolean television;
    private boolean pageLoaded;
    private boolean backInProgress;
    private boolean resumed;
    private String pendingOrigin;
    private int previousOrientation;
    private WindowInsets contentInsets;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UiModeManager mode = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        television = (mode != null && mode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
                || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK)
                || getPackageManager().hasSystemFeature("amazon.hardware.fire_tv");
        if (television) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        preferences = getSharedPreferences("hpmovies-server", MODE_PRIVATE);
        root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            contentInsets = insets;
            applyContentInsets();
            if (television || fullscreenView != null) return insets;
            // The root already protects the WebView and native connection form.
            // Do not make either child apply the same system/IME inset again.
            if (Build.VERSION.SDK_INT >= 30) return WindowInsets.CONSUMED;
            return insets.consumeSystemWindowInsets().consumeStableInsets();
        });
        if (!television && Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            // Insets below include the IME. Keep the window full-size so resize
            // plus root padding cannot subtract the keyboard height twice.
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        }
        setContentView(root);
        createConnectionView();
        showConnection(null);
        applySystemBars();
        startAutomaticConnection();
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private TextView text(String value, float size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setLineSpacing(dp(3), 1.1f);
        return view;
    }

    private void add(LinearLayout parent, View child, int marginTop) {
        LinearLayout.LayoutParams layout = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        layout.topMargin = dp(marginTop);
        parent.addView(child, layout);
    }

    private GradientDrawable shape(int color, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(8));
        if (stroke != Color.TRANSPARENT) shape.setStroke(dp(2), stroke);
        return shape;
    }

    private Button button(String value, boolean primary) {
        Button button = new Button(this);
        button.setText(value);
        button.setAllCaps(false);
        button.setTextSize(16);
        button.setTextColor(primary ? BACKGROUND : TEXT);
        button.setMinHeight(dp(52));
        button.setPadding(dp(18), dp(10), dp(18), dp(10));
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[]{android.R.attr.state_focused}, shape(primary ? Color.rgb(158, 245, 219) : Color.rgb(42, 63, 57), ACCENT));
        states.addState(new int[]{}, shape(primary ? ACCENT : SURFACE, Color.TRANSPARENT));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(Color.rgb(93, 143, 126)), states, null));
        return button;
    }

    private void createConnectionView() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        LinearLayout wrapper = new LinearLayout(this);
        wrapper.setGravity(Gravity.CENTER);
        wrapper.setPadding(dp(television ? 56 : 24), dp(24), dp(television ? 56 : 24), dp(32));
        scroll.addView(wrapper, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        wrapper.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        wrapper.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            // Activity handles orientation changes without recreation. Measure
            // within the inset content area instead of the original display.
            int available = Math.max(0, right - left - wrapper.getPaddingLeft() - wrapper.getPaddingRight());
            int width = Math.min(available, dp(600));
            LinearLayout.LayoutParams layout = (LinearLayout.LayoutParams) content.getLayoutParams();
            if (layout.width != width) {
                layout.width = width;
                content.setLayoutParams(layout);
            }
        });

        TextView brand = text("HPmovies", 34, ACCENT);
        brand.setTypeface(null, android.graphics.Typeface.BOLD);
        if (Build.VERSION.SDK_INT >= 28) brand.setAccessibilityHeading(true);
        add(content, brand, 0);
        add(content, text("Conecte ao seu PC", 22, TEXT), 18);
        add(content, text("Inicie o servidor no PC. Mantenha os aparelhos na mesma rede Wi-Fi ou Ethernet.", 16, MUTED), 8);

        LinearLayout statusRow = new LinearLayout(this);
        statusRow.setGravity(Gravity.CENTER_VERTICAL);
        progress = new ProgressBar(this);
        progress.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
        statusRow.addView(progress, new LinearLayout.LayoutParams(dp(26), dp(26)));
        statusView = text("Procurando o servidor…", 15, TEXT);
        statusView.setPadding(dp(12), 0, 0, 0);
        statusView.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        statusRow.addView(statusView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        add(content, statusRow, 20);
        searchButton = button("Procurar servidor", true);
        searchButton.setOnClickListener(view -> startAutomaticConnection());
        add(content, searchButton, 18);

        TextView label = text("Endereço do PC", 15, TEXT);
        add(content, label, 24);
        addressField = new EditText(this);
        addressField.setId(View.generateViewId());
        label.setLabelFor(addressField.getId());
        addressField.setTextSize(16);
        addressField.setSingleLine(true);
        addressField.setMinHeight(dp(52));
        addressField.setTextColor(TEXT);
        addressField.setHintTextColor(MUTED);
        addressField.setHint("192.168.1.10:4000");
        addressField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        addressField.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        addressField.setSelectAllOnFocus(true);
        addressField.setText(preferences.getString("origin", ""));
        addressField.setPadding(dp(12), dp(8), dp(12), dp(8));
        StateListDrawable fieldStates = new StateListDrawable();
        fieldStates.addState(new int[]{android.R.attr.state_focused}, shape(SURFACE, ACCENT));
        fieldStates.addState(new int[]{}, shape(SURFACE, Color.rgb(65, 70, 77)));
        addressField.setBackground(fieldStates);
        addressField.setOnEditorActionListener((view, action, event) -> {
            if (action == EditorInfo.IME_ACTION_GO) { startManualConnection(); return true; }
            return false;
        });
        add(content, addressField, 8);
        Button connectButton = button("Conectar ao endereço", false);
        connectButton.setOnClickListener(view -> startManualConnection());
        add(content, connectButton, 12);
        add(content, text("Se a busca não encontrar o PC, use o endereço exibido no terminal. O PC precisa ficar ligado durante a reprodução.", 14, MUTED), 14);
        connectionView = scroll;
        root.addView(connectionView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        content.setFocusableInTouchMode(true);
        content.requestFocus();
    }

    private int beginConnection(String message) {
        generation++;
        if (connectionTask != null) connectionTask.cancel(true);
        discovery.cancel();
        progress.setVisibility(View.VISIBLE);
        searchButton.setEnabled(false);
        searchButton.setAlpha(0.5f);
        statusView.setText(message);
        return generation;
    }

    private void startAutomaticConnection() {
        final int attempt = beginConnection("Procurando o servidor na sua rede…");
        final String saved = preferences.getString("origin", "");
        connectionTask = worker.submit(() -> {
            String selected = null;
            if (!saved.isEmpty()) {
                try {
                    String normalized = OriginPolicy.normalize(saved);
                    if (discovery.verify(normalized)) selected = normalized;
                } catch (IllegalArgumentException ignored) { /* Discard an obsolete saved value. */ }
            }
            if (selected == null && !Thread.currentThread().isInterrupted()) {
                try {
                    Set<String> candidates = discovery.find();
                    for (String candidate : candidates) {
                        if (Thread.currentThread().isInterrupted()) return;
                        if (discovery.verify(candidate)) { selected = candidate; break; }
                    }
                } catch (Exception ignored) { /* Manual connection remains available. */ }
            }
            final String result = selected;
            runOnUiThread(() -> finishConnection(attempt, result,
                    "Servidor não encontrado. Inicie o servidor no PC e confira a rede. Você também pode informar o endereço abaixo."));
        });
    }

    private void startManualConnection() {
        String normalized;
        try { normalized = OriginPolicy.normalize(addressField.getText().toString()); }
        catch (IllegalArgumentException error) {
            addressField.setError(error.getMessage());
            addressField.requestFocus();
            return;
        }
        addressField.setError(null);
        final String selected = normalized;
        final int attempt = beginConnection("Conectando ao seu PC…");
        InputMethodManager keyboard = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (keyboard != null) keyboard.hideSoftInputFromWindow(addressField.getWindowToken(), 0);
        connectionTask = worker.submit(() -> {
            boolean connected = discovery.verify(selected);
            runOnUiThread(() -> finishConnection(attempt, connected ? selected : null,
                    "Não foi possível conectar. Confira o endereço, a porta e se o servidor está ativo no PC."));
        });
    }

    private void finishConnection(int attempt, String selected, String error) {
        if (attempt != generation || isFinishing() || isDestroyed()) return;
        progress.setVisibility(View.GONE);
        searchButton.setEnabled(true);
        searchButton.setAlpha(1f);
        if (selected == null) {
            statusView.setText(error);
            if (television) searchButton.requestFocus();
            return;
        }
        preferences.edit().putString("origin", selected).apply();
        addressField.setText(selected);
        if (resumed) openServer(selected);
        else {
            // Discovery can finish while the user is in another app. Opening a
            // new autoplay-enabled WebView there could start background audio.
            pendingOrigin = selected;
            statusView.setText("Servidor encontrado.");
        }
    }

    private void showConnection(String message) {
        generation++;
        if (connectionTask != null) connectionTask.cancel(true);
        discovery.cancel();
        hideFullscreen();
        disposeWebView();
        origin = null;
        pendingOrigin = null;
        pageLoaded = false;
        connectionView.setVisibility(View.VISIBLE);
        progress.setVisibility(View.GONE);
        searchButton.setEnabled(true);
        searchButton.setAlpha(1f);
        statusView.setText(message == null ? "Pronto para procurar seu PC." : message);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (television) searchButton.requestFocus();
        applySystemBars();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openServer(String selected) {
        origin = selected;
        pageLoaded = false;
        connectionView.setVisibility(View.GONE);
        disposeWebView();
        try { webView = new WebView(this); }
        catch (RuntimeException unavailable) {
            showConnection("O WebView do aparelho não está disponível. Confira as atualizações do sistema e tente novamente.");
            return;
        }
        webView.setBackgroundColor(BACKGROUND);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // Hardware media keys and episode continuation do not generate touch gestures.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " HPmoviesAndroid/1" + (television ? " HPmoviesTV/1" : ""));
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        webView.setOnLongClickListener(view -> { showServerMenu(); return true; });
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && handleNavigation(request.getUrl().toString());
            }

            @SuppressWarnings("deprecation")
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return handleNavigation(url); }

            @Override public void onPageFinished(WebView view, String url) {
                if (view != webView || origin == null || !OriginPolicy.sameOrigin(origin, url)) return;
                pageLoaded = true;
                // Haptic feedback is unnecessary for remote-control navigation.
                if (television) view.setHapticFeedbackEnabled(false);
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (view == webView && request.isForMainFrame()) {
                    showConnection("A conexão com o PC foi interrompida. Confira o servidor e tente conectar novamente.");
                }
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (view == webView && request.isForMainFrame() && response.getStatusCode() >= 400) {
                    showConnection("O servidor não conseguiu abrir esta página. Confira o servidor e tente novamente.");
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
                fullscreenView = view;
                fullscreenCallback = callback;
                previousOrientation = getRequestedOrientation();
                if (!television) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                applySystemBars();
            }

            @Override public void onHideCustomView() { hideFullscreen(); }
        });
        root.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.requestFocus();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        webView.loadUrl(origin + "/");
    }

    private boolean handleNavigation(String url) {
        if ("hpmovies://server".equals(url) || "hpmovies://server/".equals(url)) { showServerMenu(); return true; }
        if (origin != null && OriginPolicy.sameOrigin(origin, url)) return false;
        Uri parsed = Uri.parse(url);
        if ("https".equals(parsed.getScheme()) || "http".equals(parsed.getScheme())) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, parsed)); }
            catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "Nenhum navegador disponível para abrir este link.", Toast.LENGTH_SHORT).show();
            }
        }
        return true;
    }

    private void showServerMenu() {
        if (webView == null || isFinishing()) return;
        String message = "Conectado a " + origin + ".\n\nNa TV, use as setas e OK para navegar. Voltar fecha menus e retorna à tela anterior.";
        new AlertDialog.Builder(this).setTitle("HPmovies").setMessage(message)
                .setPositiveButton("Continuar", (dialog, which) -> {})
                .setNeutralButton("Trocar servidor", (dialog, which) -> showConnection("Informe outro endereço ou procure o PC na rede."))
                .setNegativeButton("Reconectar", (dialog, which) -> {
                    showConnection("Reconectando ao PC…");
                    startAutomaticConnection();
                }).show();
    }

    private void hideFullscreen() {
        if (fullscreenView == null) return;
        root.removeView(fullscreenView);
        fullscreenView = null;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (!television) setRequestedOrientation(previousOrientation);
        if (callback != null) callback.onCustomViewHidden();
        if (webView != null) webView.requestFocus();
        applySystemBars();
    }

    private void applySystemBars() {
        // Content uses an explicit inset on phones, including Android 15 where
        // targetSdk 35 enforces edge-to-edge. TV and video remain immersive.
        int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        if (television || fullscreenView != null) {
            flags |= View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
        if (!television && Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) controller.setSystemBarsAppearance(0,
                    WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        applyContentInsets();
        // Hiding/showing system bars and rotating out of video can change every
        // edge. Re-query instead of keeping the inset from the fullscreen view.
        root.requestApplyInsets();
    }

    @SuppressWarnings("deprecation")
    private void applyContentInsets() {
        if (television || fullscreenView != null || contentInsets == null) {
            root.setPadding(0, 0, 0, 0);
            return;
        }
        if (Build.VERSION.SDK_INT >= 30) {
            Insets safe = contentInsets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            root.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return;
        }
        // API 24–29 deliver navigation/keyboard through the legacy system inset;
        // adjustResize remains enabled on those releases for IME compatibility.
        int left = contentInsets.getSystemWindowInsetLeft();
        int top = contentInsets.getSystemWindowInsetTop();
        int right = contentInsets.getSystemWindowInsetRight();
        int bottom = contentInsets.getSystemWindowInsetBottom();
        if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout cutout = contentInsets.getDisplayCutout();
            if (cutout != null) {
                left = Math.max(left, cutout.getSafeInsetLeft());
                top = Math.max(top, cutout.getSafeInsetTop());
                right = Math.max(right, cutout.getSafeInsetRight());
                bottom = Math.max(bottom, cutout.getSafeInsetBottom());
            }
        }
        root.setPadding(left, top, right, bottom);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) applySystemBars();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (fullscreenView != null) { hideFullscreen(); return; }
        if (webView == null) {
            new AlertDialog.Builder(this).setTitle("Sair do HPmovies?")
                    .setNegativeButton("Continuar", (dialog, which) -> {})
                    .setPositiveButton("Sair", (dialog, which) -> finish()).show();
            return;
        }
        if (backInProgress) return;
        if (!pageLoaded) { showConnection("Conexão cancelada. Procure o PC ou informe o endereço."); return; }
        backInProgress = true;
        final WebView current = webView;
        current.evaluateJavascript("(function(){var event=new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true});var target=document.activeElement||document;return !target.dispatchEvent(event);})()", result -> {
            backInProgress = false;
            if (current != webView || isFinishing()) return;
            if ("true".equals(result)) return;
            if (current.canGoBack()) current.goBack();
            else showServerMenu();
        });
    }

    @Override public boolean onCreateOptionsMenu(Menu menu) {
        menu.add("Servidor").setShowAsAction(MenuItem.SHOW_AS_ACTION_NEVER);
        return true;
    }

    @Override public boolean onOptionsItemSelected(MenuItem item) {
        showServerMenu();
        return true;
    }

    private String browserKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "MediaPlayPause";
            case KeyEvent.KEYCODE_MEDIA_PLAY: return "MediaPlay";
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "MediaPause";
            case KeyEvent.KEYCODE_MEDIA_NEXT: return "MediaTrackNext";
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: return "MediaTrackPrevious";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return "MediaFastForward";
            case KeyEvent.KEYCODE_MEDIA_REWIND: return "MediaRewind";
            case KeyEvent.KEYCODE_MEDIA_STOP: return "MediaStop";
            default: return null;
        }
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if (webView == null) return super.dispatchKeyEvent(event);
        if (event.getKeyCode() == KeyEvent.KEYCODE_MENU) {
            if (event.getAction() == KeyEvent.ACTION_UP) showServerMenu();
            return true;
        }
        // Keep D-pad/Enter as native WebView key events. A JavaScript-generated
        // Enter loses user activation and can block requestFullscreen or the IME.
        if (television && event.getKeyCode() == KeyEvent.KEYCODE_DPAD_CENTER) {
            return super.dispatchKeyEvent(new KeyEvent(event.getDownTime(), event.getEventTime(),
                    event.getAction(), KeyEvent.KEYCODE_ENTER, event.getRepeatCount(),
                    event.getMetaState(), event.getDeviceId(), event.getScanCode(), event.getFlags(), event.getSource()));
        }
        String key = browserKey(event.getKeyCode());
        if (key == null) return super.dispatchKeyEvent(event);
        String type = event.getAction() == KeyEvent.ACTION_DOWN ? "keydown" : "keyup";
        String script = "(function(){var target=document.activeElement||document;var event=new KeyboardEvent('" + type
                + "',{key:'" + key + "',code:'" + key + "',repeat:" + (event.getRepeatCount() > 0)
                + ",bubbles:true,cancelable:true});target.dispatchEvent(event);})()";
        webView.evaluateJavascript(script, null);
        return true;
    }

    @Override protected void onPause() {
        resumed = false;
        if (webView != null) {
            webView.evaluateJavascript("document.querySelectorAll('video,audio').forEach(function(media){media.pause();});", null);
            webView.onPause();
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (pendingOrigin != null) {
            String selected = pendingOrigin;
            pendingOrigin = null;
            openServer(selected);
        }
        if (webView != null) webView.onResume();
    }

    private void disposeWebView() {
        if (webView == null) return;
        WebView previous = webView;
        webView = null;
        previous.stopLoading();
        root.removeView(previous);
        previous.setWebViewClient(new WebViewClient());
        previous.setWebChromeClient(null);
        previous.destroy();
    }

    @Override protected void onDestroy() {
        generation++;
        if (connectionTask != null) connectionTask.cancel(true);
        discovery.cancel();
        worker.shutdownNow();
        hideFullscreen();
        disposeWebView();
        super.onDestroy();
    }
}
