package com.developerye.sporthealth;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * 原生计步核心：在 Java 侧常驻监听两个系统传感器，并自己维护「今日步数」。
 *
 * 为什么要搬到原生（原来在 src/utils/health.js 里用 plus.android.implements 做）：
 *   1. 原来监听器是**实现在 JS 引擎里**的 Java 接口 —— 每次传感器回调都要跨 Java→JS 一层。
 *      WebView 忙（地图渲染/滚动）或 JS 线程被系统冻结时，回调会丢或延迟。
 *   2. 进程被杀后 JS 监听器直接消失，detector 累计清零。
 *   3. 每次读取都「注册→等首值→3 秒超时」，超时就返回 -1，界面显示 0（看起来像失灵）。
 * 现在：Java 侧监听 + SharedPreferences 落盘，JS 只读一个数字，毫秒级返回。
 *
 * 两路传感器的分工（与厂商健康 App 读的是同一批硬件）：
 *   - TYPE_STEP_COUNTER(19)：开机以来累计，精度高，但很多机型息屏后会冻结；
 *   - TYPE_STEP_DETECTOR(18)：每落一步一个事件，实时，可能漏计。
 * 今日步数 = max( 计步器增量 , 检测器增量 )，任一失效另一路顶上。
 *
 * 每日基线（这是"准不准"的关键）：
 *   - 首装            → base = 0（开机累计全额算今天）
 *   - 正常跨天        → base = min(昨日末值, 当前读数)
 *   - 跨天且手机重启过 → 同上，min 会取到重启后的小值，不会把今天算成 0
 *   - 隔多天没开 App   → base = 当前读数（从此刻起算，绝不把几天算成今天）
 *   外加 offset：同一天内手机重启（counter 归零）时把重启前的量补回来。
 *
 * 跨天时机的精度由 StepMidnightReceiver 的每日 00:00:30 闹钟保证 —— 那一刻读到的
 * counter 才真正接近「零点累计值」；否则要等用户下次开 App 才滚动，会多算零点前那段。
 */
public final class StepCounter implements SensorEventListener {

    private static final String PREFS = "fh_step_native";
    private static final String K_DATE = "date";
    private static final String K_BASE = "base";
    private static final String K_LAST = "lastRaw";
    private static final String K_DET_BASE = "detBase";
    private static final String K_DET_TOTAL = "detTotal";
    private static final String K_OFFSET = "offset";
    private static final String K_LAST_KNOWN = "lastKnown";
    /** 按天账本（检测器事件带时间戳，逐天累加）：{"2026-12-19":1234,...}，只留最近 14 天 */
    private static final String K_LEDGER = "ledger";
    /** 单日步数上限：正常一天到不了 8 万，超过说明基线错乱 */
    private static final long DAILY_CAP = 80000L;
    /** 读数回退到这么小才认为是「手机重启」（开机后计步器从 0 开始） */
    private static final long REBOOT_MAX = 3000L;

    private static final long PERSIST_GAP_MS = 3000L;

    private static volatile StepCounter instance;

    private final Context app;
    private final SharedPreferences sp;

    private SensorManager sm;
    private HandlerThread thread;
    private Handler worker;

    /** 传感器最新读数（-1 = 还没收到） */
    private volatile long counter = -1L;
    /** 检测器事件累计（跨进程重启从持久值续上，不要清零） */
    private volatile long detTotal = 0L;
    private volatile long counterEvents = 0L;
    private volatile long detEvents = 0L;
    /** 最近一次收到 counter / detector 事件的时间戳（ms），0 = 还没收到过 */
    /** 今日检测器事件数（账本里的今日项，内存镜像） */
    private volatile long ledgerToday = 0L;
    private volatile long lastCounterAt = 0L;
    private volatile long lastDetAt = 0L;
    /** 计步器"新鲜"窗口：这么久内还收到过 counter 事件就认为它没冻结 */
    private static final long COUNTER_FRESH_MS = 20000L;
    private volatile boolean registered = false;
    private volatile String err = "";

    /** 落盘的当日状态镜像（避免每条事件都读 SharedPreferences） */
    private volatile String fDate = "";
    private volatile long fBase = -1L;
    private volatile long fLastRaw = -1L;
    private volatile long fDetBase = 0L;
    private volatile long fOffset = 0L;
    private volatile long lastPersistAt = 0L;

    private StepCounter(Context ctx) {
        Context c = ctx;
        try {
            Context ac = ctx.getApplicationContext();
            if (ac != null) c = ac;
        } catch (Throwable t) {
            // 拿不到 applicationContext 就退回传入的 Context
        }
        this.app = c;
        this.sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            fDate = sp.getString(K_DATE, "");
            fBase = sp.getLong(K_BASE, -1L);
            fLastRaw = sp.getLong(K_LAST, -1L);
            fDetBase = sp.getLong(K_DET_BASE, 0L);
            // ⚠️ 不再采信历史 offset：老版本（test-116 之前）会把"开机累计"累加进 offset，
            // 那份脏值留在 SharedPreferences 里会让今日步数一进来就多出几万（用户实测七万多）。
            // 现在彻底不用 offset，直接归零。
            fOffset = 0L;
            detTotal = sp.getLong(K_DET_TOTAL, 0L);
            ledgerToday = readLedgerToday(sp.getString(K_LEDGER, ""), todayStr());
        } catch (Throwable t) {
            err = "load:" + t;
        }
    }

    public static StepCounter get(Context ctx) {
        StepCounter c = instance;
        if (c != null) return c;
        synchronized (StepCounter.class) {
            if (instance == null) instance = new StepCounter(ctx);
            return instance;
        }
    }

    // ===== 供 JS 桥调用的静态入口 =====

    /** 注册监听（幂等）。返回是否至少注册成功一路。 */
    public static boolean start(Context ctx) {
        try {
            return get(ctx).startInternal();
        } catch (Throwable t) {
            return false;
        }
    }

    /** 今日步数；-1 表示两路都还没就绪（调用方应沿用上次值，不要显示 0） */
    public static int getTodaySteps(Context ctx) {
        try {
            return get(ctx).stepsNow();
        } catch (Throwable t) {
            return -1;
        }
    }

    /**
     * 两路原始读数，返回 JSON 字符串（避免 JS 侧解析数组）。
     * 形如 {"counter":1234,"det":56,"ok":true,"err":""}
     */
    public static String getBranchesJson(Context ctx) {
        StepCounter sc = get(ctx);
        boolean ok = sc.counter >= 0L || sc.detEvents > 0L;
        return "{\"counter\":" + sc.counter
                + ",\"det\":" + sc.detTotal
                + ",\"ok\":" + (ok ? "true" : "false")
                + ",\"err\":\"" + escape(sc.err) + "\"}";
    }

    /** 诊断信息（真机排查用） */
    public static String getDiagJson(Context ctx) {
        StepCounter sc = get(ctx);
        return "{\"registered\":" + (sc.registered ? "true" : "false")
                + ",\"counter\":" + sc.counter
                + ",\"det\":" + sc.detTotal
                + ",\"cb\":" + sc.counterEvents
                + ",\"ev\":" + sc.detEvents
                + ",\"base\":" + sc.fBase
                + ",\"lastRaw\":" + sc.fLastRaw
                + ",\"offset\":" + sc.fOffset
                + ",\"ledgerToday\":" + sc.ledgerToday
                + ",\"counterAgeMs\":" + (sc.lastCounterAt > 0L ? (System.currentTimeMillis() - sc.lastCounterAt) : -1L)
                + ",\"detAgeMs\":" + (sc.lastDetAt > 0L ? (System.currentTimeMillis() - sc.lastDetAt) : -1L)
                + ",\"date\":\"" + escape(sc.fDate) + "\""
                + ",\"err\":\"" + escape(sc.err) + "\"}";
    }

    /**
     * 首次安装校准：用户输入「系统计步 / 手机自带健康 App 显示的今日步数」，
     * 我们把基线对齐过去 —— base = counter − 用户输入值。
     *
     * 为什么需要：系统计步器只给「开机以来的累计」，不告诉我们今天从哪开始；
     * 首装时我们只能从安装那一刻起算（之前走的步数看不到）。
     * 让用户报一次数就能一次校准准，之后靠零点闹钟滚动。
     *
     * @return 是否校准成功（计步器还没读数时返回 false）
     */
    public static boolean calibrateToday(Context ctx, int todaySteps) {
        try {
            StepCounter sc = get(ctx);
            long want = Math.max(0L, Math.min(DAILY_CAP, (long) todaySteps));
            // ⚠️ 计步器（counter）可能还没出数 —— 刚授权后传感器要几百毫秒到几秒才有第一帧，
            //    有些机型甚至只有检测器、没有 counter。原来这里直接 return false，
            //    用户看到的就是"计步器还没就绪"（实测反馈）。
            //    现在：**账本今日项一定对齐**（检测器那一路），counter 有读数才顺带对齐基线。
            sc.ledgerToday = want;
            sc.fDate = todayStr();
            sc.fDetBase = sc.detTotal;
            sc.fOffset = 0L;
            if (sc.counter >= 0L) {
                long base = sc.counter - want;
                if (base < 0L) base = 0L;
                sc.fBase = base;
                sc.fLastRaw = sc.counter;
            }
            sc.persist(true);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * 校准后强制重算：把"陈旧读数"早退条件清掉并立刻返回今日步数。
     *
     * 为什么需要：computeSteps 里有一条"读数比 lastRaw 小就整条作废、沿用上次值"的保护；
     * 校准刚写完基线时，如果 counter 还没跟上最新值，就会命中这条早退，
     * 页面读到的还是校准前的旧数字（用户反馈"校准成功但三环不变，要大退重进才刷新"）。
     */
    public static int forceRefresh(Context ctx) {
        try {
            StepCounter sc = get(ctx);
            if (sc.counter >= 0L) sc.fLastRaw = sc.counter;
            sc.persist(true);
            return sc.stepsNow();
        } catch (Throwable t) {
            return -1;
        }
    }

    /** 每天零点后由闹钟调用：促使状态滚动到新的一天（此时 counter 最接近零点值） */
    public static void rolloverNow(Context ctx) {
        try {
            get(ctx).stepsNow();
            get(ctx).persist(true);
        } catch (Throwable t) {
            // 闹钟链路失败不能影响主流程
        }
    }

    /**
     * 确保计步服务在跑（JS 桥在 App 启动/回前台时调用）。
     * 顺带排上零点闹钟 —— 两者都在这里做，JS 侧只需要一次调用。
     */
    public static void ensureService(Context ctx) {
        try {
            ctx.startService(new Intent(ctx, StepTrackService.class));
        } catch (Throwable t) {
            // 后台启动可能被系统拒绝；不影响读取（读取会当场注册监听）
        }
        try {
            StepScheduler.scheduleMidnight(ctx);
        } catch (Throwable t) {
            // 忽略
        }
    }

    // ===== 监听器 =====

    private boolean startInternal() {
        if (registered) return true;
        try {
            sm = (SensorManager) app.getSystemService(Context.SENSOR_SERVICE);
            if (sm == null) {
                err = "no-sensor-manager";
                return false;
            }
            thread = new HandlerThread("fh-step");
            thread.start();
            worker = new Handler(thread.getLooper());

            boolean a = false;
            boolean b = false;
            Sensor cs = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (cs != null) {
                a = sm.registerListener(this, cs, SensorManager.SENSOR_DELAY_NORMAL, worker);
            } else if (err.length() == 0) {
                err = "no-counter";
            }
            Sensor ds = sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            if (ds != null) {
                b = sm.registerListener(this, ds, SensorManager.SENSOR_DELAY_NORMAL, worker);
            } else if (err.length() == 0) {
                err = "no-detector";
            }
            registered = a || b;
            if (!registered && err.length() == 0) err = "register-failed";
            return registered;
        } catch (Throwable t) {
            err = "start:" + t;
            return false;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        try {
            if (event == null || event.sensor == null || event.values == null || event.values.length == 0) {
                return;
            }
            int type = event.sensor.getType();
            if (type == Sensor.TYPE_STEP_COUNTER) {
                counterEvents++;
                long v = (long) event.values[0];
                if (v >= 0L) {
                    counter = v;
                    lastCounterAt = System.currentTimeMillis();
                    maybePersist(false);
                }
            } else if (type == Sensor.TYPE_STEP_DETECTOR) {
                detEvents++;
                detTotal++;
                ledgerToday++;
                lastDetAt = System.currentTimeMillis();
                maybePersist(false);
            }
        } catch (Throwable t) {
            err = "event:" + t;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // 不需要处理
    }

    // ===== 今日步数解算 =====

    private int stepsNow() {
        long steps = computeSteps();
        if (steps < 0L) {
            // 两路都还没就绪：返回上次已知值，避免界面闪成 0
            return (int) Math.max(0L, sp.getLong(K_LAST_KNOWN, 0L));
        }
        int out = (int) Math.min(999999L, steps);
        try {
            sp.edit().putLong(K_LAST_KNOWN, out).apply();
        } catch (Throwable t) {
            // ignore
        }
        persist(false);
        return out;
    }

    private long computeSteps() {
        String today = todayStr();
        boolean newDay = !today.equals(fDate);

        if (newDay) {
            long base;
            if (fLastRaw < 0L) {
                // 首装：**从此刻起算**，不把开机累计算成今天（否则开机几周就是几十万步）。
                // 首装当天的步数由检测器账本从安装那一刻开始记。
                base = counter >= 0L ? counter : 0L;
                ledgerToday = 0L;
            } else if (counter < 0L) {
                base = fLastRaw; // 传感器暂无值：沿用上次末值
            } else if (daysBetween(fDate, today) > 1) {
                base = counter; // 隔多天没开：从此刻起算，绝不虚增
            } else {
                base = Math.min(fLastRaw, counter); // 隔一天（含手机重启）
            }
            // 结算昨天：账本里记的是检测器逐天累加的结果，跨天时落盘保留，
            // 这样"隔几天没开 App"也能看到每一天各自的步数（不会全挤到今天）。
            settleLedger(fDate, today, ledgerToday);
            ledgerToday = 0L;
            fBase = base;
            fDate = today;
            fDetBase = detTotal;
            fOffset = 0L;
            fLastRaw = counter >= 0L ? counter : fLastRaw;
            persist(true);
        } else {
            // 同一天内读数回退：**不再累加 offset**（offset 累加是虚增的根源：
            // 一次误判就把「开机累计」整段算进今天，用户实测到七万多步）。
            //   · 读数掉到接近 0 → 判定为真重启：基线直接重设为当前读数
            //     （丢掉重启前那部分，宁可少算也不虚增）
            //   · 只是变小了（陈旧读数 / 批次延迟）→ 这次读数整条作废，不动基线
            if (counter >= 0L && fLastRaw >= 0L && counter < fLastRaw) {
                if (counter < REBOOT_MAX) {
                    fBase = counter;
                    fOffset = 0L;
                } else {
                    // 陈旧读数：沿用上次落盘的值（不能动基线，也不能把这次读数算进去）
                    try {
                        return sp.getLong(K_LAST_KNOWN, 0L);
                    } catch (Throwable t) {
                        return 0L;
                    }
                }
            }
            if (counter >= 0L) fLastRaw = counter;
            // 检测器计数跨进程已续上；若仍回退（系统清零）则重设基线
            if (detTotal < fDetBase) fDetBase = detTotal;
        }

        // ⚠️ 早退条件要把账本算进去：校准后 counter 可能还是 -1（传感器没出数），
        //    这时如果按原条件早退返回 -1，页面读到的就是 0 —— 用户实测
        //    "已校准：输入 4161，当前读数 0"，进 App 三环也不更新。
        //    账本里有校准值时必须照常返回（下面 counter < 0 会走 dDelta）。
        if (counter < 0L && detTotal <= 0L && ledgerToday <= 0L) return -1L;

        // 不再叠加 offset（见构造器里的说明）
        long cDelta = 0L;
        if (counter >= 0L && counter >= fBase) cDelta += counter - fBase;
        long dDelta = Math.max(0L, ledgerToday);

        // 两路融合（规则与 utils/steps-math.js 的 fuseSteps 一致）：
        //   · 计步器新鲜（20s 内还收到过 counter 事件）→ 只信计步器
        //     （硬件累计最准；检测器会虚增，不能无脑取 max）
        //   · 冻结 / 从没收到过事件 → 用检测器补上
        long now = System.currentTimeMillis();
        boolean fresh = lastCounterAt > 0L && (now - lastCounterAt) <= COUNTER_FRESH_MS;
        if (counter < 0L) return dDelta;          // 计步器完全不可用
        if (cDelta < 0L) return dDelta;           // 读数回退：不采信计步器
        long out;
        if (dDelta > 0L && cDelta > dDelta * 3L + 5000L) {
            // 交叉校验：计步器算出来的比检测器多 3 倍以上 —— 几乎一定是基线错乱
            // （检测器只会漏计，不会虚高）。取检测器，别把几万步的假数字显示出去。
            out = dDelta;
        } else {
            out = fresh ? cDelta : Math.max(cDelta, dDelta);
        }
        return Math.min(DAILY_CAP, out);
    }

    private void maybePersist(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastPersistAt < PERSIST_GAP_MS) return;
        persist(force);
    }

    private void persist(boolean sync) {
        try {
            lastPersistAt = System.currentTimeMillis();
            SharedPreferences.Editor e = sp.edit()
                    .putString(K_DATE, fDate)
                    .putLong(K_BASE, fBase)
                    .putLong(K_LAST, fLastRaw)
                    .putLong(K_DET_BASE, fDetBase)
                    .putLong(K_DET_TOTAL, detTotal)
                    .putLong(K_OFFSET, fOffset)
                    .putString(K_LEDGER, ledgerJson());
            if (sync) e.commit();
            else e.apply();
        } catch (Throwable t) {
            err = "persist:" + t;
        }
    }

    // ===== 工具 =====

    private static String todayStr() {
        try {
            return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        } catch (Throwable t) {
            return "";
        }
    }

    /** 两个 yyyy-MM-dd 之间差几天（解析失败返回 1，按"隔一天"处理最保守） */
    private static long daysBetween(String from, String to) {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date a = f.parse(from);
            Date b = f.parse(to);
            if (a == null || b == null) return 1L;
            long diff = b.getTime() - a.getTime();
            long days = Math.round(diff / 86400000.0);
            return days < 0L ? 1L : days;
        } catch (Throwable t) {
            return 1L;
        }
    }

    /** 从账本 JSON 里取某天的值（没有就 0）；解析失败一律当 0，绝不抛 */
    private static long readLedgerToday(String json, String date) {
      try {
        if (json == null || json.length() < 3 || date == null) return 0L;
        String key = "\"" + date + "\":";
        int i = json.indexOf(key);
        if (i < 0) return 0L;
        int j = i + key.length();
        int k = j;
        while (k < json.length() && (Character.isDigit(json.charAt(k)))) k++;
        if (k == j) return 0L;
        return Long.parseLong(json.substring(j, k));
      } catch (Throwable t) {
        return 0L;
      }
    }

    /** 把某天的值写进账本（保留最近 14 天）；date 为空表示只做清理 */
    private void settleLedger(String date, String today, long steps) {
        try {
            String raw = sp.getString(K_LEDGER, "");
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            if (raw != null && raw.length() > 2) {
                String body = raw.substring(1, raw.length() - 1);
                String[] parts = body.split(",");
                for (String p : parts) {
                    if (p == null || p.length() < 3) continue;
                    int c = p.indexOf(':');
                    if (c < 0) continue;
                    String d = p.substring(0, c).replace("\"", "").trim();
                    if (d.length() != 10) continue;
                    if (daysBetween(d, today) > 14) continue; // 过期丢弃
                    if (!first) sb.append(',');
                    sb.append(p.trim());
                    first = false;
                }
            }
            if (date != null && date.length() == 10 && steps > 0L) {
                if (!first) sb.append(',');
                sb.append('"').append(date).append("\":").append(steps);
            }
            sb.append('}');
            sp.edit().putString(K_LEDGER, sb.toString()).apply();
        } catch (Throwable t) {
            // 账本写不进去不影响主流程
        }
    }

    /** 账本 JSON（含今日项），用于落盘 */
    private String ledgerJson() {
        try {
            String raw = sp.getString(K_LEDGER, "");
            String today = todayStr();
            StringBuilder sb = new StringBuilder();
            if (raw != null && raw.length() > 2) {
                String body = raw.substring(1, raw.length() - 1).trim();
                if (body.length() > 0) sb.append(body);
            }
            if (ledgerToday > 0L) {
                if (sb.length() > 0) sb.append(',');
                sb.append('"').append(today).append("\":").append(ledgerToday);
            }
            return "{" + sb + "}";
        } catch (Throwable t) {
            return "{}";
        }
    }

    private static String escape(String s) {
        if (s == null) return "";
        return s.replace("\\", "/").replace("\"", "'").replace("\n", " ");
    }

    /** 供闹钟/开机链路计算"下一个零点后 30 秒" */
    static long nextMidnightMs() {
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, 1);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 30);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }
}
