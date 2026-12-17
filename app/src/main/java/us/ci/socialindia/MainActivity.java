package us.ci.socialindia;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.media.MediaScannerConnection;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;
import androidx.webkit.ServiceWorkerControllerCompat;
import androidx.webkit.ServiceWorkerWebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.tasks.Task;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends AppCompatActivity {

    public static final String TARGET_URL = "https://socialindia.web.app/";
    private static final String GITHUB_RELEASE_MANIFEST_URL =
            "https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/download/latest-apk/version.json";
    private static final String DEFAULT_RELEASE_APK_URL =
            "https://github.com/gaur12av678-dotcom/socialindia-bharat/releases/download/latest-apk/app-release.apk";
    private static final String NOTIFICATION_CHANNEL_ID = "socialindia_alerts";
    private static final String EXTRA_NOTIFICATION_ROUTE = "notification_route";
    private static final String PREFS_NAME = "socialindia_prefs";
    private static final String PREF_ASKED_NOTIF_PERM = "asked_notification_permission";

    private WebView webView;
    private SwipeRefreshLayout swipeRefreshLayout;
    private ProgressBar progressBar;
    private FrameLayout fullscreenContainer;
    private ViewGroup layoutError;
    private Button btnRetry;
    private View launchSplashOverlay;
    private volatile boolean isInitialLaunchFinished = false;
    private final Runnable dismissLaunchOverlayFallback = this::dismissInitialLaunchOverlay;

    // Fullscreen video playback state
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private int preFullscreenOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    private volatile boolean isLandscapeFullscreenLocked = false;

    // File Chooser state for uploads
    private ValueCallback<Uri[]> mFilePathCallback;
    private Uri mCameraPhotoUri;
    private Uri mCameraVideoUri;

    // Back press tracker
    private long lastBackPressTime = 0;

    // Native Google Sign-In & App Update bridge state
    private boolean isPageLoaded = false;
    private String pendingAuthIdToken = null;
    private String pendingAuthAccessToken = null;
    private String pendingAuthError = null;
    private String pendingUpdateManifestJson = null;
    private String pendingNotificationRoute = null;
    private volatile boolean isDownloadingUpdate = false;
    private volatile boolean allowNativePullToRefresh = false;
    private File pendingInstallApkFile = null;
    private final ExecutorService backgroundExecutor = Executors.newCachedThreadPool();
    private final Set<String> savedGalleryMediaKeys = Collections.synchronizedSet(new HashSet<>());
    private ConnectivityManager.NetworkCallback networkCallback = null;

    // Runtime notification permission launcher (Android 13+)
    private final ActivityResultLauncher<String> notificationPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), isGranted ->
                    deliverNotificationPermissionStateToWeb(Boolean.TRUE.equals(isGranted) && hasAppNotificationPermission()));

    // Native Google Sign-In launcher
    private final ActivityResultLauncher<Intent> googleSignInLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                try {
                    Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
                    GoogleSignInAccount account = task.getResult(ApiException.class);
                    if (account != null && account.getIdToken() != null && !account.getIdToken().isEmpty()) {
                        deliverGoogleAuthTokensToWeb(account.getIdToken(), "");
                        return;
                    }
                    deliverGoogleAuthErrorToWeb("Google sign-in returned no ID token. Check the Web client ID configuration.");
                } catch (ApiException e) {
                    int statusCode = e.getStatusCode();
                    if (statusCode == CommonStatusCodes.CANCELED || statusCode == 12501) {
                        deliverGoogleAuthErrorToWeb("cancelled");
                    } else {
                        String message = statusCode == 10
                                ? "Google sign-in configuration error (10). Check the Android package name and SHA-1 in Firebase."
                                : "Google sign-in failed (code " + statusCode + ").";
                        deliverGoogleAuthErrorToWeb(message);
                    }
                } catch (Throwable t) {
                    deliverGoogleAuthErrorToWeb("Native Google sign-in failed: " + t.getClass().getSimpleName());
                }
            });

    // Permission request launcher for Web Audio/Camera
    private PermissionRequest pendingWebPermissionRequest;
    private final ActivityResultLauncher<String[]> webPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), result -> {
                if (pendingWebPermissionRequest != null) {
                    runOnUiThread(() -> {
                        ArrayList<String> grantedResources = new ArrayList<>();
                        boolean cameraGranted = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
                        boolean audioGranted = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;

                        for (String r : pendingWebPermissionRequest.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && cameraGranted) {
                                grantedResources.add(r);
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && audioGranted) {
                                grantedResources.add(r);
                            }
                        }

                        if (!grantedResources.isEmpty()) {
                            pendingWebPermissionRequest.grant(grantedResources.toArray(new String[0]));
                        } else {
                            pendingWebPermissionRequest.deny();
                        }
                        pendingWebPermissionRequest = null;
                    });
                }
            });

    // Activity Result Launcher for modern file selection
    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (mFilePathCallback == null) return;

                Uri[] results = null;
                if (result.getResultCode() == Activity.RESULT_OK) {
                    Intent data = result.getData();
                    if (data != null) {
                        String dataString = data.getDataString();
                        if (dataString != null) {
                            results = new Uri[]{Uri.parse(dataString)};
                        } else if (data.getClipData() != null) {
                            final int count = data.getClipData().getItemCount();
                            results = new Uri[count];
                            for (int i = 0; i < count; i++) {
                                results[i] = data.getClipData().getItemAt(i).getUri();
                            }
                        }
                    }

                    // Fallback to captured camera image/video if intent data was empty
                    if (results == null) {
                        if (mCameraPhotoUri != null && checkFileExists(mCameraPhotoUri)) {
                            results = new Uri[]{mCameraPhotoUri};
                        } else if (mCameraVideoUri != null && checkFileExists(mCameraVideoUri)) {
                            results = new Uri[]{mCameraVideoUri};
                        }
                    }
                }

                mFilePathCallback.onReceiveValue(results);
                mFilePathCallback = null;
                mCameraPhotoUri = null;
                mCameraVideoUri = null;
            });

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        // Bind Views
        webView = findViewById(R.id.webView);
        swipeRefreshLayout = findViewById(R.id.swipeRefreshLayout);
        progressBar = findViewById(R.id.progressBar);
        fullscreenContainer = findViewById(R.id.fullscreenContainer);
        layoutError = findViewById(R.id.layoutError);
        btnRetry = findViewById(R.id.btnRetry);
        launchSplashOverlay = findViewById(R.id.launchSplashOverlay);
        if (progressBar != null) {
            progressBar.setVisibility(View.GONE);
        }
        if (launchSplashOverlay != null) {
            launchSplashOverlay.postDelayed(dismissLaunchOverlayFallback, 6000);
        }

        // Configure Swipe to Refresh (disabled by default; SPA controls pull-to-refresh)
        swipeRefreshLayout.setColorSchemeColors(ContextCompat.getColor(this, R.color.primary));
        swipeRefreshLayout.setEnabled(false);
        swipeRefreshLayout.setOnChildScrollUpCallback((parent, child) ->
                !allowNativePullToRefresh || webView == null || webView.getScrollY() > 0);
        swipeRefreshLayout.setOnRefreshListener(() -> {
            if (!allowNativePullToRefresh) {
                swipeRefreshLayout.setRefreshing(false);
                return;
            }
            if (isNetworkAvailable()) {
                updateWebViewCacheMode(true);
                webView.reload();
            } else {
                swipeRefreshLayout.setRefreshing(false);
                updateWebViewCacheMode(false);
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('socialindia:downloads_changed'));",
                            null
                    );
                }
            }
        });

        // Retry Button on Offline Error View (only shown if never cached online before)
        btnRetry.setOnClickListener(v -> {
            if (isNetworkAvailable()) {
                hideErrorView();
                updateWebViewCacheMode(true);
                webView.loadUrl(TARGET_URL);
            } else {
                Toast.makeText(MainActivity.this, R.string.still_offline, Toast.LENGTH_SHORT).show();
            }
        });

        // Setup WebView settings and clients
        setupWebView();

        // Prepare native notification channel & request Android 13+ notification permission once
        createNotificationChannel();
        maybeRequestInitialNotificationPermission();

        // Monitor network transitions to sync WebView cache mode & offline UI bar
        registerNetworkObserver();

        // Setup Back Button Navigation
        setupBackNavigation();

        // Initial Load — always launch TARGET_URL using cached Service Worker / WebView storage when offline
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            updateWebViewCacheMode(isNetworkAvailable());
            webView.loadUrl(TARGET_URL);
        }

        handleIncomingIntent(getIntent());
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.surface_bg));
        WebSettings webSettings = webView.getSettings();

        // Core Capabilities
        webSettings.setJavaScriptEnabled(true);
        webSettings.setDomStorageEnabled(true);
        webSettings.setDatabaseEnabled(true);
        webSettings.setAllowFileAccess(true);
        webSettings.setAllowContentAccess(true);

        // Viewport & Scaling
        webSettings.setUseWideViewPort(true);
        webSettings.setLoadWithOverviewMode(true);
        webSettings.setSupportZoom(false);
        webSettings.setBuiltInZoomControls(false);

        // Media & Autoplay
        webSettings.setMediaPlaybackRequiresUserGesture(false);

        // Windows & Cache
        webSettings.setJavaScriptCanOpenWindowsAutomatically(true);
        webSettings.setSupportMultipleWindows(false);
        webSettings.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);

        // Configure Service Worker settings explicitly for offline WebView support
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) {
            ServiceWorkerWebSettingsCompat swSettings = ServiceWorkerControllerCompat.getInstance().getServiceWorkerWebSettings();
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_CONTENT_ACCESS)) {
                swSettings.setAllowContentAccess(true);
            }
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_FILE_ACCESS)) {
                swSettings.setAllowFileAccess(true);
            }
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_CACHE_MODE)) {
                swSettings.setCacheMode(WebSettings.LOAD_DEFAULT);
            }
        }

        // Mixed Content
        webSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        // User Agent (dynamically includes real APK versionName & versionCode)
        String originalUA = webSettings.getUserAgentString();
        webSettings.setUserAgentString(
                originalUA + " SocialIndiaApp/" + getInstalledVersionName() + " Build/" + getInstalledVersionCode()
        );

        // Cookie Configuration
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Scroll listener to disable pull-to-refresh when scrolled inside webpage
        webView.getViewTreeObserver().addOnScrollChangedListener(() -> {
            swipeRefreshLayout.setEnabled(allowNativePullToRefresh && webView.getScrollY() == 0);
        });

        // Expose native Google Sign-In & Custom Tab OAuth bridge to WebView JS
        webView.addJavascriptInterface(new AndroidAuthBridge(), "SocialIndiaAndroid");

        // Intercept APK downloads natively inside app instead of opening external browser
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && isAllowedApkDownloadUrl(url)
                    && (url.toLowerCase(Locale.ROOT).contains(".apk")
                    || "application/vnd.android.package-archive".equalsIgnoreCase(mimetype))) {
                runOnUiThread(() -> startNativeApkUpdate(url, ""));
            } else if (url != null) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {}
            }
        });

        // Set WebViewClient
        webView.setWebViewClient(new SocialIndiaWebViewClient());

        // Set WebChromeClient
        webView.setWebChromeClient(new SocialIndiaWebChromeClient());
    }

    private void setupBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // 1. If currently in fullscreen video mode, exit fullscreen & restore portrait/sensor orientation
                if (customView != null) {
                    hideCustomView();
                    return;
                }
                if (isLandscapeFullscreenLocked) {
                    exitImmersiveLandscape();
                    if (webView != null) {
                        webView.evaluateJavascript(
                                "try{window.dispatchEvent(new CustomEvent('socialindia:exit-app-fullscreen'));}catch(e){}",
                                null
                        );
                    }
                    return;
                }

                // 2. If web view can navigate back, unload active media audio and go back
                if (webView.canGoBack()) {
                    stopAllWebMedia(true);
                    webView.goBack();
                    return;
                }

                // 3. Double-tap to exit app
                long currentTime = System.currentTimeMillis();
                if (currentTime - lastBackPressTime < 2000) {
                    stopAllWebMedia(true);
                    if (webView != null) {
                        webView.onPause();
                        webView.pauseTimers();
                    }
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                } else {
                    lastBackPressTime = currentTime;
                    Toast.makeText(MainActivity.this, R.string.exit_prompt, Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private void dismissInitialLaunchOverlay() {
        if (isInitialLaunchFinished) return;
        isInitialLaunchFinished = true;
        if (launchSplashOverlay == null) return;
        launchSplashOverlay.removeCallbacks(dismissLaunchOverlayFallback);
        if (launchSplashOverlay.getVisibility() != View.VISIBLE) {
            launchSplashOverlay.setVisibility(View.GONE);
            return;
        }
        launchSplashOverlay.animate()
                .alpha(0f)
                .setDuration(180)
                .withEndAction(() -> {
                    if (launchSplashOverlay != null) {
                        launchSplashOverlay.setVisibility(View.GONE);
                        launchSplashOverlay.setAlpha(1f);
                    }
                })
                .start();
    }

    private void dismissInitialLaunchOverlayImmediate() {
        isInitialLaunchFinished = true;
        if (launchSplashOverlay != null) {
            launchSplashOverlay.removeCallbacks(dismissLaunchOverlayFallback);
            launchSplashOverlay.animate().cancel();
            launchSplashOverlay.setVisibility(View.GONE);
            launchSplashOverlay.setAlpha(1f);
        }
    }

    private void showErrorView() {
        dismissInitialLaunchOverlayImmediate();
        swipeRefreshLayout.setVisibility(View.GONE);
        layoutError.setVisibility(View.VISIBLE);
    }

    private void hideErrorView() {
        layoutError.setVisibility(View.GONE);
        swipeRefreshLayout.setVisibility(View.VISIBLE);
    }

    private void updateWebViewCacheMode(boolean online) {
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        settings.setCacheMode(online ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
    }

    private void dispatchConnectivityToWeb(boolean online) {
        if (webView == null) return;
        String eventName = online ? "online" : "offline";
        webView.post(() -> webView.evaluateJavascript("window.dispatchEvent(new Event('" + eventName + "'));", null));
    }

    private void registerNetworkObserver() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null || networkCallback != null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                runOnUiThread(() -> {
                    updateWebViewCacheMode(true);
                    if (layoutError.getVisibility() == View.VISIBLE) {
                        hideErrorView();
                        webView.loadUrl(TARGET_URL);
                    } else {
                        dispatchConnectivityToWeb(true);
                    }
                });
            }

            @Override
            public void onLost(@NonNull Network network) {
                runOnUiThread(() -> {
                    boolean stillOnline = isNetworkAvailable();
                    updateWebViewCacheMode(stillOnline);
                    if (!stillOnline) {
                        dispatchConnectivityToWeb(false);
                    }
                });
            }
        };
        try {
            cm.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception ignored) {
            networkCallback = null;
        }
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network network = cm.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities capabilities = cm.getNetworkCapabilities(network);
        return capabilities != null && (
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ||
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
    }

    private boolean checkFileExists(Uri uri) {
        if (uri == null || uri.getPath() == null) return false;
        File file = new File(uri.getPath());
        return file.exists() && file.length() > 0;
    }

    // ==========================================
    // Fullscreen Video Handling (YouTube-style Auto Landscape in App)
    // ==========================================
    private void enterImmersiveLandscape() {
        if (!isLandscapeFullscreenLocked) {
            preFullscreenOrientation = getRequestedOrientation();
        }
        isLandscapeFullscreenLocked = true;
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void exitImmersiveLandscape() {
        isLandscapeFullscreenLocked = false;
        setRequestedOrientation(
                preFullscreenOrientation == ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        ? ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                        : preFullscreenOrientation
        );

        Window window = getWindow();
        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }

    private void showCustomView(View view, WebChromeClient.CustomViewCallback callback) {
        if (customView != null) {
            callback.onCustomViewHidden();
            return;
        }

        customView = view;
        customViewCallback = callback;

        swipeRefreshLayout.setVisibility(View.GONE);
        fullscreenContainer.setVisibility(View.VISIBLE);
        fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Force horizontal landscape orientation & hide System UI for immersive video playback
        enterImmersiveLandscape();
    }

    private void hideCustomView() {
        if (customView == null) return;

        fullscreenContainer.removeView(customView);
        fullscreenContainer.setVisibility(View.GONE);
        swipeRefreshLayout.setVisibility(View.VISIBLE);

        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
        }

        customView = null;
        customViewCallback = null;

        // Restore previous orientation & System UI
        exitImmersiveLandscape();
    }

    // ==========================================
    // Native Google Sign-In, App Version & Real APK Updater Bridge
    // ==========================================
    private class AndroidAuthBridge {
        @JavascriptInterface
        public boolean isNativeAuthSupported() {
            return true;
        }

        @JavascriptInterface
        public void startGoogleSignIn() {
            runOnUiThread(() -> launchGoogleSignIn());
        }

        @JavascriptInterface
        public long getAppVersionCode() {
            return getInstalledVersionCode();
        }

        @JavascriptInterface
        public String getAppVersionName() {
            return getInstalledVersionName();
        }

        @JavascriptInterface
        public boolean isAppUpdateSupported() {
            return true;
        }

        @JavascriptInterface
        public boolean canRequestPackageInstalls() {
            return canRequestPackageInstallsCompat();
        }

        @JavascriptInterface
        public void openInstallPermissionSettings() {
            runOnUiThread(() -> launchUnknownAppSourcesSettings());
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(String apkUrl, String versionName) {
            runOnUiThread(() -> startNativeApkUpdate(apkUrl, versionName));
        }

        @JavascriptInterface
        public void checkNativeReleaseManifest() {
            fetchLatestReleaseManifestFromGitHub();
        }

        @JavascriptInterface
        public void setPullToRefreshAllowed(boolean allowed) {
            allowNativePullToRefresh = allowed;
            runOnUiThread(() -> {
                if (swipeRefreshLayout != null && webView != null) {
                    boolean enable = allowed && webView.getScrollY() == 0;
                    swipeRefreshLayout.setEnabled(enable);
                    if (!enable && swipeRefreshLayout.isRefreshing()) {
                        swipeRefreshLayout.setRefreshing(false);
                    }
                }
            });
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return hasAppNotificationPermission();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                    return;
                }
                if (!NotificationManagerCompat.from(MainActivity.this).areNotificationsEnabled()) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                        startActivity(intent);
                    } catch (Exception ignored) {}
                } else {
                    deliverNotificationPermissionStateToWeb(true);
                }
            });
        }

        @JavascriptInterface
        public void showNotification(String notificationId, String title, String body, String routePath) {
            runOnUiThread(() -> displayNativeNotification(notificationId, title, body, routePath));
        }

        @JavascriptInterface
        public boolean isGalleryAutoSaveSupported() {
            return true;
        }

        @JavascriptInterface
        public void saveImageToGallery(String imageUrl, String fileName, boolean silent) {
            saveMediaToAndroidGallery(imageUrl, fileName, "image", silent);
        }

        @JavascriptInterface
        public void downloadMedia(String url, String fileName, String mediaType) {
            saveMediaToAndroidGallery(url, fileName, mediaType, false);
        }

        @JavascriptInterface
        public boolean isLandscapeFullscreenSupported() {
            return true;
        }

        @JavascriptInterface
        public void enterLandscapeFullscreen() {
            runOnUiThread(() -> enterImmersiveLandscape());
        }

        @JavascriptInterface
        public void exitLandscapeFullscreen() {
            runOnUiThread(() -> exitImmersiveLandscape());
        }

        @JavascriptInterface
        public void notifyAppReady() {
            runOnUiThread(MainActivity.this::dismissInitialLaunchOverlay);
        }
    }

    private String sanitizeMediaFilename(String rawName, boolean isVideo, String fallbackExt) {
        String base = rawName != null ? rawName.trim() : "";
        base = base.replaceAll("[\\\\/:*?\"<>|]+", "_");
        if (base.isEmpty()) {
            base = (isVideo ? "SocialIndia_Video_" : "SocialIndia_Photo_")
                    + System.currentTimeMillis() + "." + fallbackExt;
        }
        if (!base.contains(".")) {
            base = base + "." + fallbackExt;
        }
        return base;
    }

    private String inferImageOrVideoMime(String fileName, String mediaType, String contentTypeHeader) {
        if (contentTypeHeader != null) {
            String clean = contentTypeHeader.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if (clean.startsWith("image/") || clean.startsWith("video/")) {
                return clean;
            }
        }
        String lower = fileName != null ? fileName.toLowerCase(Locale.ROOT) : "";
        if ("video".equalsIgnoreCase(mediaType) || lower.endsWith(".mp4") || lower.endsWith(".mov")
                || lower.endsWith(".webm") || lower.endsWith(".m4v") || lower.endsWith(".mkv")) {
            if (lower.endsWith(".webm")) return "video/webm";
            return "video/mp4";
        }
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "image/jpeg";
    }

    private String extensionForMime(String mime, boolean isVideo) {
        if (mime == null) return isVideo ? "mp4" : "jpg";
        String lower = mime.toLowerCase(Locale.ROOT);
        if (lower.contains("png")) return "png";
        if (lower.contains("webp")) return "webp";
        if (lower.contains("gif")) return "gif";
        if (lower.contains("webm")) return "webm";
        if (lower.contains("mp4") || isVideo) return "mp4";
        return "jpg";
    }

    private void saveMediaToAndroidGallery(String rawUrl, String rawFileName, String rawMediaType, boolean silent) {
        if (rawUrl == null) return;
        final String cleanUrl = rawUrl.trim();
        if (cleanUrl.isEmpty()) return;
        final boolean isDataUrl = cleanUrl.startsWith("data:image/") || cleanUrl.startsWith("data:video/");
        final boolean isHttpUrl = cleanUrl.startsWith("https://") || cleanUrl.startsWith("http://");
        if (!isDataUrl && !isHttpUrl) return;

        final boolean isVideo = "video".equalsIgnoreCase(rawMediaType)
                || cleanUrl.startsWith("data:video/");

        final String dedupeKey = cleanUrl.length() > 200
                ? cleanUrl.substring(0, 120) + "_" + cleanUrl.length() + "_" + (rawFileName != null ? rawFileName : "")
                : cleanUrl;

        if (silent && !savedGalleryMediaKeys.add(dedupeKey)) {
            return;
        }

        backgroundExecutor.execute(() -> {
            HttpURLConnection conn = null;
            InputStream input = null;
            OutputStream output = null;
            Uri insertedUri = null;
            boolean saved = false;
            try {
                String mimeType = null;
                byte[] dataBytes = null;

                if (isDataUrl) {
                    int commaIdx = cleanUrl.indexOf(',');
                    if (commaIdx > 0) {
                        String meta = cleanUrl.substring(5, commaIdx);
                        int semiIdx = meta.indexOf(';');
                        mimeType = semiIdx > 0 ? meta.substring(0, semiIdx) : meta;
                        String payload = cleanUrl.substring(commaIdx + 1);
                        dataBytes = Base64.decode(payload, Base64.DEFAULT);
                        input = new ByteArrayInputStream(dataBytes);
                    }
                } else {
                    conn = openConnectionWithRedirects(cleanUrl, 20000);
                    int code = conn.getResponseCode();
                    if (code >= 200 && code < 300) {
                        mimeType = conn.getContentType();
                        input = new BufferedInputStream(conn.getInputStream());
                    }
                }

                if (input == null) {
                    if (silent) savedGalleryMediaKeys.remove(dedupeKey);
                    return;
                }

                String resolvedMime = inferImageOrVideoMime(rawFileName, rawMediaType, mimeType);
                String ext = extensionForMime(resolvedMime, isVideo);
                String safeName = sanitizeMediaFilename(rawFileName, isVideo, ext);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, resolvedMime);
                    values.put(
                            MediaStore.MediaColumns.RELATIVE_PATH,
                            (isVideo ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/SocialIndia"
                    );
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                    Uri collectionUri = isVideo
                            ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                            : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    insertedUri = getContentResolver().insert(collectionUri, values);
                    if (insertedUri != null) {
                        output = getContentResolver().openOutputStream(insertedUri);
                        if (output != null) {
                            byte[] buffer = new byte[16384];
                            int bytesRead;
                            long totalWritten = 0;
                            while ((bytesRead = input.read(buffer)) != -1) {
                                totalWritten += bytesRead;
                                if (totalWritten > 50L * 1024L * 1024L) {
                                    throw new IOException("Media exceeds 50MB limit");
                                }
                                output.write(buffer, 0, bytesRead);
                            }
                            output.flush();
                            output.close();
                            output = null;

                            ContentValues doneValues = new ContentValues();
                            doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                            getContentResolver().update(insertedUri, doneValues, null, null);
                            saved = true;
                        }
                    }
                } else {
                    String baseType = isVideo ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES;
                    boolean canWritePublic = ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.WRITE_EXTERNAL_STORAGE
                    ) == PackageManager.PERMISSION_GRANTED;

                    File parentDir = canWritePublic
                            ? new File(Environment.getExternalStoragePublicDirectory(baseType), "SocialIndia")
                            : new File(getExternalFilesDir(baseType), "SocialIndia");

                    if (!parentDir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        parentDir.mkdirs();
                    }
                    File outFile = new File(parentDir, safeName);
                    output = new FileOutputStream(outFile);
                    byte[] buffer = new byte[16384];
                    int bytesRead;
                    long totalWritten = 0;
                    while ((bytesRead = input.read(buffer)) != -1) {
                        totalWritten += bytesRead;
                        if (totalWritten > 50L * 1024L * 1024L) {
                            throw new IOException("Media exceeds 50MB limit");
                        }
                        output.write(buffer, 0, bytesRead);
                    }
                    output.flush();
                    output.close();
                    output = null;

                    MediaScannerConnection.scanFile(
                            MainActivity.this,
                            new String[]{outFile.getAbsolutePath()},
                            new String[]{resolvedMime},
                            null
                    );
                    saved = true;
                }
            } catch (Exception ignored) {
                if (insertedUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        getContentResolver().delete(insertedUri, null, null);
                    } catch (Exception ignored2) {}
                }
                if (silent) savedGalleryMediaKeys.remove(dedupeKey);
            } finally {
                if (input != null) {
                    try { input.close(); } catch (IOException ignored) {}
                }
                if (output != null) {
                    try { output.close(); } catch (IOException ignored) {}
                }
                if (conn != null) {
                    conn.disconnect();
                }
            }

            if (saved && !silent) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        isVideo ? "Video saved to Gallery" : "Photo saved to Gallery",
                        Toast.LENGTH_SHORT
                ).show());
            } else if (!saved && !silent) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Could not save media to Gallery",
                        Toast.LENGTH_SHORT
                ).show());
            }
        });
    }

    private void stopAllWebMedia(boolean unload) {
        if (webView == null) return;
        final String unloadArg = unload ? "true" : "false";
        try {
            webView.evaluateJavascript(
                    "try{if(window.__socialIndiaStopAllMedia){window.__socialIndiaStopAllMedia(" + unloadArg + ");}}catch(e){}"
                            + "try{window.dispatchEvent(new CustomEvent('socialindia:stop-all-media',{detail:{unload:" + unloadArg + "}}));}catch(e){}"
                            + "document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();m.muted=true;m.defaultMuted=true;m.volume=0;if(" + unloadArg + "){m.removeAttribute('src');m.load();}}catch(e){}});"
                            + "document.querySelectorAll('iframe').forEach(function(f){try{var s=f.getAttribute('src')||'';if(s.indexOf('youtube.com/embed')!==-1||s.indexOf('youtube-nocookie.com/embed')!==-1){f.contentWindow&&f.contentWindow.postMessage('{\"event\":\"command\",\"func\":\"mute\",\"args\":[]}','*');f.contentWindow&&f.contentWindow.postMessage('{\"event\":\"command\",\"func\":\"pauseVideo\",\"args\":[]}','*');f.contentWindow&&f.contentWindow.postMessage('{\"event\":\"command\",\"func\":\"stopVideo\",\"args\":[]}','*');f.contentWindow&&f.contentWindow.postMessage('{\"event\":\"command\",\"func\":\"mute\",\"args\":\"\"}','*');f.contentWindow&&f.contentWindow.postMessage('{\"event\":\"command\",\"func\":\"pauseVideo\",\"args\":\"\"}','*');if(" + unloadArg + "){f.setAttribute('src','about:blank');}}}catch(e){}});"
                            + "try{if(navigator.mediaSession){navigator.mediaSession.playbackState='none';}}catch(e){}",
                    null
            );
        } catch (Exception ignored) {}
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    NOTIFICATION_CHANNEL_ID,
                    "SocialIndia Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Likes, comments, new followers, and creator updates from SocialIndia");
            channel.enableVibration(true);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private boolean hasAppNotificationPermission() {
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private void maybeRequestInitialNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            if (!prefs.getBoolean(PREF_ASKED_NOTIF_PERM, false)) {
                prefs.edit().putBoolean(PREF_ASKED_NOTIF_PERM, true).apply();
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
    }

    private void deliverNotificationPermissionStateToWeb(boolean granted) {
        if (webView == null || !isPageLoaded) return;
        String js = "try{window.dispatchEvent(new CustomEvent('socialindia:notification-permission',{detail:{granted:"
                + (granted ? "true" : "false") + "}}));}catch(e){}";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private String normalizeNotificationRoute(String routePath) {
        if (routePath == null || routePath.trim().isEmpty()) {
            return "/notifications";
        }
        String trimmed = routePath.trim();
        if (!trimmed.startsWith("/")) {
            trimmed = "/" + trimmed;
        }
        return trimmed;
    }

    private void displayNativeNotification(String notificationId, String title, String body, String routePath) {
        if (!hasAppNotificationPermission()) return;
        createNotificationChannel();

        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : getString(R.string.app_name);
        String safeBody = body != null ? body.trim() : "";
        String cleanRoute = normalizeNotificationRoute(routePath);

        Intent tapIntent = new Intent(this, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        tapIntent.putExtra(EXTRA_NOTIFICATION_ROUTE, cleanRoute);

        int uniqueId = (notificationId != null && !notificationId.isEmpty())
                ? notificationId.hashCode()
                : (int) (System.currentTimeMillis() & 0x7fffffff);

        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                uniqueId,
                tapIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

        try {
            NotificationManagerCompat.from(this).notify(uniqueId, builder.build());
        } catch (SecurityException ignored) {}
    }

    private void navigateToNotificationRoute(String routePath) {
        String cleanRoute = normalizeNotificationRoute(routePath);
        if (webView == null || !isPageLoaded) {
            pendingNotificationRoute = cleanRoute;
            return;
        }
        pendingNotificationRoute = null;
        String js = "try{window.history.pushState(null,'',"
                + JSONObject.quote(cleanRoute)
                + ");window.dispatchEvent(new PopStateEvent('popstate'));}catch(e){}";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @SuppressWarnings("deprecation")
    private long getInstalledVersionCode() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return pInfo.getLongVersionCode();
            }
            return pInfo.versionCode;
        } catch (Exception e) {
            return 1L;
        }
    }

    private String getInstalledVersionName() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            return pInfo.versionName != null ? pInfo.versionName : "1.0.0";
        } catch (Exception e) {
            return "1.0.0";
        }
    }

    private boolean canRequestPackageInstallsCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return getPackageManager().canRequestPackageInstalls();
            } catch (Exception e) {
                return false;
            }
        }
        return true;
    }

    private void launchUnknownAppSourcesSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                Toast.makeText(this, R.string.update_install_permission, Toast.LENGTH_LONG).show();
            } catch (Exception e) {
                dispatchUpdateProgress("error", 0, "", "Could not open install permission settings.");
            }
        }
    }

    private boolean isAllowedApkDownloadUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            String host = uri.getHost();
            if (host == null) return false;
            String lower = host.toLowerCase(Locale.ROOT);
            return isInternalHost(lower)
                    || lower.equals("github.com")
                    || lower.endsWith(".github.com")
                    || lower.endsWith(".githubusercontent.com")
                    || lower.equals("firebasestorage.googleapis.com")
                    || lower.equals("storage.googleapis.com");
        } catch (Exception e) {
            return false;
        }
    }

    private HttpURLConnection openConnectionWithRedirects(String initialUrl, int timeoutMs) throws IOException {
        String currentUrl = initialUrl;
        for (int i = 0; i < 6; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setRequestProperty("User-Agent", "SocialIndiaApp/" + getInstalledVersionName());
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Redirect without location");
                }
                currentUrl = new URL(new URL(currentUrl), location).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects");
    }

    private void dispatchUpdateProgress(String status, int progress, String versionName, String errorMessage) {
        if (webView == null) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("status", status);
            payload.put("progress", progress);
            payload.put("versionName", versionName != null ? versionName : "");
            payload.put("error", errorMessage != null ? errorMessage : "");
            String js = "if(window.__onAndroidUpdateProgress){window.__onAndroidUpdateProgress(" + payload.toString() + ");}";
            webView.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {}
    }

    private void startNativeApkUpdate(String rawApkUrl, String versionName) {
        if (isDownloadingUpdate) return;
        String resolvedUrl = (rawApkUrl != null && !rawApkUrl.trim().isEmpty())
                ? rawApkUrl.trim()
                : DEFAULT_RELEASE_APK_URL;
        if (!isAllowedApkDownloadUrl(resolvedUrl)) {
            dispatchUpdateProgress("error", 0, versionName, "Untrusted update download link.");
            return;
        }
        if (!isNetworkAvailable()) {
            dispatchUpdateProgress("error", 0, versionName, getString(R.string.still_offline));
            return;
        }

        isDownloadingUpdate = true;
        dispatchUpdateProgress("downloading", 1, versionName, "");

        backgroundExecutor.execute(() -> {
            HttpURLConnection conn = null;
            File downloadsDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (downloadsDir == null) {
                downloadsDir = getCacheDir();
            }
            File partFile = new File(downloadsDir, "SocialIndia-update.apk.part");
            File finalFile = new File(downloadsDir, "SocialIndia-update.apk");

            try {
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                conn = openConnectionWithRedirects(resolvedUrl, 25000);
                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IOException("Download failed (HTTP " + statusCode + ")");
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                int lastReportedProgress = 1;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        if (totalBytes > 0) {
                            int pct = (int) Math.min(99, Math.max(1, (downloaded * 100L) / totalBytes));
                            if (pct >= lastReportedProgress + 2 || pct == 99) {
                                lastReportedProgress = pct;
                                dispatchUpdateProgress("downloading", pct, versionName, "");
                            }
                        } else {
                            int estPct = (int) Math.min(95, Math.max(5, downloaded / (120 * 1024)));
                            if (estPct >= lastReportedProgress + 4) {
                                lastReportedProgress = estPct;
                                dispatchUpdateProgress("downloading", estPct, versionName, "");
                            }
                        }
                    }
                    out.getFD().sync();
                }

                if (!partFile.exists() || partFile.length() < 100000L) {
                    throw new IOException("Downloaded APK appears incomplete.");
                }
                if (finalFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalFile.delete();
                }
                if (!partFile.renameTo(finalFile)) {
                    throw new IOException("Could not prepare update package.");
                }

                dispatchUpdateProgress("downloading", 100, versionName, "");
                runOnUiThread(() -> {
                    isDownloadingUpdate = false;
                    if (!canRequestPackageInstallsCompat()) {
                        pendingInstallApkFile = finalFile;
                        dispatchUpdateProgress("permission_required", 100, versionName, "");
                        launchUnknownAppSourcesSettings();
                    } else {
                        dispatchUpdateProgress("installing", 100, versionName, "");
                        launchApkInstaller(finalFile);
                    }
                });
            } catch (Exception e) {
                isDownloadingUpdate = false;
                if (partFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
                dispatchUpdateProgress("error", 0, versionName,
                        e.getMessage() != null ? e.getMessage() : "Update download failed.");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private void launchApkInstaller(File apkFile) {
        try {
            Uri apkUri = FileProvider.getUriForFile(
                    this,
                    getApplicationContext().getPackageName() + ".fileprovider",
                    apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(installIntent);
        } catch (Exception e) {
            dispatchUpdateProgress("error", 0, "",
                    "Could not open Android installer. Try downloading from browser.");
        }
    }

    private void fetchLatestReleaseManifestFromGitHub() {
        if (!isNetworkAvailable()) return;
        backgroundExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openConnectionWithRedirects(GITHUB_RELEASE_MANIFEST_URL, 10000);
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }
                String jsonStr = sb.toString().trim();
                if (jsonStr.startsWith("{")) {
                    // Validate JSON before forwarding
                    new JSONObject(jsonStr);
                    deliverUpdateManifestToWeb(jsonStr);
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private void deliverUpdateManifestToWeb(String manifestJson) {
        if (manifestJson == null || manifestJson.isEmpty()) return;
        pendingUpdateManifestJson = manifestJson;
        if (webView == null || !isPageLoaded) return;
        String js = "if(window.__onNativeAppUpdateManifest){window.__onNativeAppUpdateManifest(" + manifestJson + ");}";
        webView.post(() -> {
            webView.evaluateJavascript(js, null);
            pendingUpdateManifestJson = null;
        });
    }

    private void launchGoogleSignIn() {
        String webClientId = getString(R.string.google_web_client_id).trim();
        if (webClientId.isEmpty()) {
            deliverGoogleAuthErrorToWeb("Native Google Sign-In is not configured: missing Web client ID.");
            return;
        }
        try {
            GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                    .requestIdToken(webClientId)
                    .requestEmail()
                    .build();
            GoogleSignInClient client = GoogleSignIn.getClient(this, gso);
            client.signOut().addOnCompleteListener(this, task -> {
                try {
                    googleSignInLauncher.launch(client.getSignInIntent());
                } catch (Throwable t) {
                    deliverGoogleAuthErrorToWeb("Native Google sign-in could not start: " + t.getClass().getSimpleName());
                }
            });
        } catch (Throwable t) {
            deliverGoogleAuthErrorToWeb("Native Google sign-in could not start: " + t.getClass().getSimpleName());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String notifRoute = intent.getStringExtra(EXTRA_NOTIFICATION_ROUTE);
        if (notifRoute != null && !notifRoute.trim().isEmpty()) {
            intent.removeExtra(EXTRA_NOTIFICATION_ROUTE);
            navigateToNotificationRoute(notifRoute);
            return;
        }
        Uri data = intent.getData();
        if (data == null) return;

        if ("https".equalsIgnoreCase(data.getScheme()) && data.getHost() != null && isInternalHost(data.getHost())) {
            if (webView != null) {
                webView.loadUrl(data.toString());
            }
        }
    }

    private void deliverGoogleAuthTokensToWeb(String idToken, String accessToken) {
        pendingAuthIdToken = null;
        pendingAuthAccessToken = null;
        pendingAuthError = null;
        if (webView == null || !isPageLoaded) {
            pendingAuthIdToken = idToken;
            pendingAuthAccessToken = accessToken;
            return;
        }
        String js = "if(window.__onAndroidGoogleAuthSuccess){window.__onAndroidGoogleAuthSuccess("
                + JSONObject.quote(idToken != null ? idToken : "") + ","
                + JSONObject.quote(accessToken != null ? accessToken : "") + ");}";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void deliverGoogleAuthErrorToWeb(String errorMessage) {
        pendingAuthIdToken = null;
        pendingAuthAccessToken = null;
        pendingAuthError = null;
        if (webView == null || !isPageLoaded) {
            pendingAuthError = errorMessage;
            return;
        }
        String js = "if(window.__onAndroidGoogleAuthError){window.__onAndroidGoogleAuthError("
                + JSONObject.quote(errorMessage != null ? errorMessage : "Google sign-in failed.") + ");}";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void flushPendingAuthResult() {
        if (pendingAuthIdToken != null || pendingAuthAccessToken != null) {
            deliverGoogleAuthTokensToWeb(pendingAuthIdToken, pendingAuthAccessToken);
        } else if (pendingAuthError != null) {
            deliverGoogleAuthErrorToWeb(pendingAuthError);
        }
        if (pendingUpdateManifestJson != null) {
            deliverUpdateManifestToWeb(pendingUpdateManifestJson);
        }
        if (pendingNotificationRoute != null) {
            navigateToNotificationRoute(pendingNotificationRoute);
        }
    }

    private boolean isInternalHost(String host) {
        if (host == null) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        return lower.equals("socialindia.web.app")
                || lower.endsWith(".socialindia.web.app")
                || lower.equals("socialindia-96fa1.web.app")
                || lower.equals("socialindia-96fa1.firebaseapp.com")
                || lower.equals("socialindia.firebaseapp.com")
                || lower.equals("socialindia.us.ci")
                || lower.endsWith(".socialindia.us.ci")
                || lower.equals("socialindia.com")
                || lower.endsWith(".socialindia.com");
    }

    // ==========================================
    // Web Clients
    // ==========================================
    private class SocialIndiaWebViewClient extends WebViewClient {
        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            isPageLoaded = false;
            if (isInitialLaunchFinished) {
                progressBar.setVisibility(View.VISIBLE);
            } else {
                progressBar.setVisibility(View.GONE);
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            isPageLoaded = true;
            progressBar.setVisibility(View.GONE);
            swipeRefreshLayout.setRefreshing(false);
            if (url != null && !url.startsWith("chrome-error://")) {
                hideErrorView();
                if (!isInitialLaunchFinished) {
                    view.postDelayed(MainActivity.this::dismissInitialLaunchOverlay, 400);
                }
            }
            CookieManager.getInstance().flush();
            flushPendingAuthResult();
            fetchLatestReleaseManifestFromGitHub();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request.isForMainFrame()) {
                progressBar.setVisibility(View.GONE);
                swipeRefreshLayout.setRefreshing(false);
                Uri uri = request.getUrl();
                boolean isInternalRequest = uri != null && isInternalHost(uri.getHost());
                if (isInternalRequest && !isPageLoaded && !isNetworkAvailable()) {
                    showErrorView();
                }
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            String host = uri.getHost();

            // Keep internal website URLs within WebView
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                String path = uri.getPath();
                if (path != null && path.toLowerCase(Locale.ROOT).endsWith(".apk")
                        && isAllowedApkDownloadUrl(uri.toString())) {
                    runOnUiThread(() -> startNativeApkUpdate(uri.toString(), ""));
                    return true;
                }
                if (isInternalHost(host)) {
                    return false;
                }
            }

            // Safely resolve intent:// URLs
            if ("intent".equalsIgnoreCase(scheme)) {
                try {
                    Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                    if (intent.resolveActivity(getPackageManager()) != null) {
                        startActivity(intent);
                        return true;
                    }
                    String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                    if (fallbackUrl != null) {
                        view.loadUrl(fallbackUrl);
                        return true;
                    }
                } catch (Exception ignored) {}
                return true;
            }

            // Launch external intents (e.g. mailto, tel, whatsapp, maps) in external apps
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }

    private class SocialIndiaWebChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            super.onProgressChanged(view, newProgress);
            if (newProgress < 100 && isInitialLaunchFinished) {
                progressBar.setVisibility(View.VISIBLE);
                progressBar.setProgress(newProgress);
            } else {
                progressBar.setVisibility(View.GONE);
            }
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            MainActivity.this.showCustomView(view, callback);
        }

        @Override
        public void onHideCustomView() {
            MainActivity.this.hideCustomView();
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> {
                String[] resources = request.getResources();
                ArrayList<String> permissionsToRequest = new ArrayList<>();

                for (String r : resources) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                            permissionsToRequest.add(Manifest.permission.CAMERA);
                        }
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                            permissionsToRequest.add(Manifest.permission.RECORD_AUDIO);
                        }
                    }
                }

                if (!permissionsToRequest.isEmpty()) {
                    pendingWebPermissionRequest = request;
                    webPermissionLauncher.launch(permissionsToRequest.toArray(new String[0]));
                } else {
                    request.grant(resources);
                }
            });
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
            if (mFilePathCallback != null) {
                mFilePathCallback.onReceiveValue(null);
            }
            mFilePathCallback = filePathCallback;

            Intent takePictureIntent = null;
            Intent takeVideoIntent = null;
            ArrayList<Intent> cameraIntents = new ArrayList<>();

            // Prepare camera image capture intent
            try {
                File photoFile = createImageFile();
                if (photoFile != null) {
                    mCameraPhotoUri = FileProvider.getUriForFile(
                            MainActivity.this,
                            getApplicationContext().getPackageName() + ".fileprovider",
                            photoFile);
                    takePictureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, mCameraPhotoUri);
                    cameraIntents.add(takePictureIntent);
                }
            } catch (Exception ignored) {}

            // Prepare camera video capture intent
            try {
                File videoFile = createVideoFile();
                if (videoFile != null) {
                    mCameraVideoUri = FileProvider.getUriForFile(
                            MainActivity.this,
                            getApplicationContext().getPackageName() + ".fileprovider",
                            videoFile);
                    takeVideoIntent = new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
                    takeVideoIntent.putExtra(MediaStore.EXTRA_OUTPUT, mCameraVideoUri);
                    cameraIntents.add(takeVideoIntent);
                }
            } catch (Exception ignored) {}

            // Create file chooser intent
            Intent contentSelectionIntent = fileChooserParams.createIntent();
            contentSelectionIntent.addCategory(Intent.CATEGORY_OPENABLE);
            if (fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                contentSelectionIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }

            Intent chooserIntent = new Intent(Intent.ACTION_CHOOSER);
            chooserIntent.putExtra(Intent.EXTRA_INTENT, contentSelectionIntent);
            chooserIntent.putExtra(Intent.EXTRA_TITLE, "Select Video or Media");
            if (!cameraIntents.isEmpty()) {
                chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, cameraIntents.toArray(new Intent[0]));
            }

            try {
                fileChooserLauncher.launch(chooserIntent);
            } catch (Exception e) {
                mFilePathCallback.onReceiveValue(null);
                mFilePathCallback = null;
                return false;
            }

            return true;
        }
    }

    private File createImageFile() throws IOException {
        String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
        String imageFileName = "IMG_" + timeStamp + "_";
        File storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        return File.createTempFile(imageFileName, ".jpg", storageDir);
    }

    private File createVideoFile() throws IOException {
        String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
        String videoFileName = "VID_" + timeStamp + "_";
        File storageDir = getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        return File.createTempFile(videoFileName, ".mp4", storageDir);
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        stopAllWebMedia(false);
        super.onPause();
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onStop() {
        stopAllWebMedia(false);
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
            updateWebViewCacheMode(isNetworkAvailable());
        }
        if (pendingInstallApkFile != null && pendingInstallApkFile.exists() && canRequestPackageInstallsCompat()) {
            File fileToInstall = pendingInstallApkFile;
            pendingInstallApkFile = null;
            dispatchUpdateProgress("installing", 100, "", "");
            launchApkInstaller(fileToInstall);
        }
    }

    @Override
    protected void onDestroy() {
        if (customView != null) {
            hideCustomView();
        }
        stopAllWebMedia(true);
        if (launchSplashOverlay != null) {
            launchSplashOverlay.removeCallbacks(dismissLaunchOverlayFallback);
        }
        backgroundExecutor.shutdownNow();
        if (networkCallback != null) {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                try {
                    cm.unregisterNetworkCallback(networkCallback);
                } catch (Exception ignored) {}
            }
            networkCallback = null;
        }
        if (webView != null) {
            try {
                webView.stopLoading();
                webView.loadUrl("about:blank");
                webView.onPause();
                webView.removeAllViews();
            } catch (Exception ignored) {}
            webView.destroy();
        }
        super.onDestroy();
    }
}
