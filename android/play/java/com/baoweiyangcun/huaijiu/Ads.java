package com.baoweiyangcun.huaijiu;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.widget.FrameLayout;
import android.widget.TextView;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.appopen.AppOpenAd;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Google Play 版的广告（AdMob），只在 Gradle 的 play 版本里编译；侧载版用 android/sideload/ 里的空实现。
 * 两种：游玩前的开屏广告（下面「开屏广告」一节），和玩家自己点 📺 看的激励视频。
 * 网页通过 SVAds（下面带 @JavascriptInterface 的方法，跑在 WebView 的 JS 桥线程上）问有没有广告、要求播放，
 * 结果经 AdSink 回到 android/app.js 的 SVApp.onAd，由网页发奖励。
 * 流程：UMP 征求同意（欧盟 / 英国等地区要求，其它地区直接通过）→ 初始化 SDK → 预加载一条 → 播完再加载下一条。
 * 广告位 ID 来自 BuildConfig（android/build.gradle.kts：调试版固定用谷歌的测试 ID，正式版用 gradle.properties 里的）。
 */
final class Ads {
    static final boolean ENABLED = true;

    private final Activity activity;
    private final AdSink sink;
    private final ConsentInformation consent;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicBoolean initialized = new AtomicBoolean();
    private volatile RewardedAd ad;   // 加载好、还没播的那条；JS 桥线程也会读
    private boolean loading;          // 以下几个只在主线程读写
    private int failures;
    private boolean destroyed;

    /* 开屏广告：冷启动时游戏上面先盖一层「广告加载中」，广告放完或者等不到就拿掉。
       等不到（国内没开 VPN、手机没有谷歌服务、没填充）也只让玩家等几秒，不会玩不了 */
    private static final long OPEN_TTL = 4 * 3600_000L;          // 开屏广告加载后 4 小时作废（AdMob 的规定）
    private static final long OPEN_WAIT = 6_000L;                // 同意流程走完后最多再等 6 秒
    private static final long OPEN_WAIT_MAX = 15_000L;           // 不管卡在哪，盖层最多 15 秒
    private static final long OPEN_AGAIN_AFTER = 30 * 60_000L;   // 切到后台超过 30 分钟再回来，再放一条
    private AppOpenAd openAd;
    private long openAdAt;
    private boolean openLoading;
    private View gate;               // 冷启动时盖在游戏上面的那层
    private boolean consentDone;     // 同意表单走完了（之前不放开屏广告，免得压在表单上）
    private boolean fullScreen;      // 正在放全屏广告（开屏 / 激励）：这时切后台再回来不算「离开很久」
    private long stoppedAt;

    Ads(Activity activity, AdSink sink) {
        this.activity = activity;
        this.sink = sink;
        consent = UserMessagingPlatform.getConsentInformation(activity);
    }

    /** onCreate 里调：先盖上开屏广告的等待层，再更新同意状态，需要时弹同意表单；以前已经同意过的不用等这一步，直接初始化 */
    void start(FrameLayout root) {
        addGate(root);
        main.postDelayed(this::dropGate, OPEN_WAIT_MAX);
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, formError -> consentFinished()),
                requestError -> consentFinished());   // 没网之类：沿用上次的同意结果
        initIfAllowed();
    }

    private void consentFinished() {
        consentDone = true;
        initIfAllowed();
        if (!consent.canRequestAds()) { dropGate(); return; }   // 不让放广告：直接进游戏
        main.postDelayed(this::dropGate, OPEN_WAIT);
        showOpenAtStart();
    }

    private void initIfAllowed() {
        if (destroyed || !consent.canRequestAds() || initialized.getAndSet(true)) return;
        // 玩家里有不少小朋友：最多放 PG 级（建议家长指导）的广告
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
                .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_PG).build());
        // 官方建议在后台线程初始化，免得拖慢启动
        new Thread(() -> MobileAds.initialize(activity.getApplicationContext(), status -> main.post(() -> { load(); loadOpen(); }))).start();
    }

    /* ---------- 开屏广告 ---------- */
    private void addGate(FrameLayout root) {
        FrameLayout g = new FrameLayout(activity);
        g.setBackgroundColor(0xFF7FD0FF);                  // 和游戏加载画面同一个天蓝色
        g.setClickable(true);                              // 盖着的时候点不到游戏
        TextView t = new TextView(activity);
        t.setText("广告加载中，马上开始游戏…");
        t.setTextColor(0xFF4A3210);
        t.setTextSize(18);
        g.addView(t, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        root.addView(g, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        gate = g;
    }

    private void dropGate() {
        if (gate == null) return;
        ((ViewGroup) gate.getParent()).removeView(gate);
        gate = null;
    }

    private boolean openFresh() {
        return openAd != null && SystemClock.elapsedRealtime() - openAdAt < OPEN_TTL;
    }

    private void loadOpen() {
        if (destroyed || openLoading || openFresh()) return;
        openAd = null;
        openLoading = true;
        AppOpenAd.load(activity, BuildConfig.ADMOB_APPOPEN_ID, new AdRequest.Builder().build(), new AppOpenAd.AppOpenAdLoadCallback() {
            @Override
            public void onAdLoaded(AppOpenAd loaded) {
                openLoading = false;
                openAd = loaded;
                openAdAt = SystemClock.elapsedRealtime();
                showOpenAtStart();
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                openLoading = false;
                if (consentDone) dropGate();                 // 这次没有开屏广告：直接进游戏，下次启动再试
            }
        });
    }

    // 冷启动：同意流程走完、广告也到了，而且还在等（没超时）就放
    private void showOpenAtStart() {
        if (gate != null && consentDone && openFresh()) showOpen();
    }

    private void showOpen() {
        if (destroyed || fullScreen || !openFresh()) return;
        final AppOpenAd showing = openAd;
        openAd = null;
        fullScreen = true;
        showing.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdDismissedFullScreenContent() {
                fullScreen = false;
                dropGate();
                loadOpen();                                  // 备好下一条（下次启动 / 长时间离开再回来用）
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError error) {
                fullScreen = false;
                dropGate();
                loadOpen();
            }
        });
        showing.show(activity);
    }

    /** onStart：在后台待了 30 分钟以上再回来，也先放一条开屏广告（自己放的激励视频切出去再回来不算） */
    void onForeground() {
        long away = stoppedAt > 0 ? SystemClock.elapsedRealtime() - stoppedAt : 0;
        stoppedAt = 0;
        if (gate != null || fullScreen || away < OPEN_AGAIN_AFTER || !initialized.get()) return;
        if (openFresh()) showOpen(); else loadOpen();
    }

    /** onStop */
    void onBackground() {
        stoppedAt = fullScreen ? 0 : SystemClock.elapsedRealtime();
    }

    private void load() {
        if (destroyed || ad != null || loading) return;
        loading = true;
        RewardedAd.load(activity, BuildConfig.ADMOB_REWARDED_ID, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(RewardedAd loaded) {
                loading = false;
                failures = 0;
                ad = loaded;
                sink.send("ready", false);
            }

            @Override
            public void onAdFailedToLoad(LoadAdError error) {
                loading = false;
                // 没填充 / 没网：10 秒、20 秒、40 秒……最多隔 10 分钟再试
                main.postDelayed(Ads.this::load, Math.min(600_000L, 10_000L << Math.min(failures++, 6)));
            }
        });
    }

    @JavascriptInterface
    public boolean isReady() {
        return ad != null;
    }

    /** 播放加载好的那条，没有就返回 false。看没看完在关掉时一起报（closed + earned） */
    @JavascriptInterface
    public boolean show() {
        final RewardedAd showing = ad;
        if (showing == null) return false;
        ad = null;
        main.post(() -> {
            final boolean[] earned = {false};
            fullScreen = true;
            showing.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override
                public void onAdDismissedFullScreenContent() {
                    fullScreen = false;
                    sink.send("closed", earned[0]);
                    load();
                }

                @Override
                public void onAdFailedToShowFullScreenContent(AdError error) {
                    fullScreen = false;
                    sink.send("failed", false);
                    load();
                }
            });
            showing.show(activity, reward -> earned[0] = true);
        });
        return true;
    }

    /** 欧盟 / 英国等地区要求能随时改同意设置：这时游戏设置里显示「广告隐私选项」 */
    @JavascriptInterface
    public boolean privacyOptionsRequired() {
        return consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    @JavascriptInterface
    public void showPrivacyOptions() {
        main.post(() -> UserMessagingPlatform.showPrivacyOptionsForm(activity, formError -> initIfAllowed()));
    }

    void destroy() {
        destroyed = true;
        main.removeCallbacksAndMessages(null);
    }
}
