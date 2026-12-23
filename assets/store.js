/* ------------------------------------------------------------------
   予約デモ 共通データ層
   患者画面と管理画面が同じ localStorage を読み書きして連動する。
   本番ではこの層が WordPress の DB / REST API に置き換わる。
------------------------------------------------------------------ */
(function (global) {
  'use strict';

  var KEY = 'kasuyaReserveDemo.v1';

  /* ----- 初期設定（かすや歯科医院の実際の診療時間に合わせてある） ----- */
  var DEFAULTS = {
    settings: {
      mode: 'day',              // 'day' = A案（日単位 ○△×）/ 'slot' = B案（時間枠）
      closedWeekdays: [0, 4],   // 日曜・木曜（木曜は手術日で一般診療は休診）
      closedHolidays: true,     // 祝日を休診にする
      closedDates: [],          // 臨時休診日（YYYY-MM-DD）
      leadDays: 1,              // 何日先から受け付けるか（1 = 翌日から）
      rangeDays: 60,            // 何日先まで受け付けるか
      amStart: '09:30',
      amEnd: '12:30',
      pmStart: '14:00',
      pmEnd: '19:00',
      satPmEnd: '17:00',        // 土曜の午後は 17:00 まで
      slotMinutes: 30,          // B案の枠の長さ
      capacity: 2,              // 同時に受けられる人数（チェア数）
      notifyEmail: 'reserve@example.com'
    },
    dayStatus: {},              // 医院が手で上書きした日 { 'YYYY-MM-DD': 'open'|'few'|'closed' }
    bookings: []
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    var data = null;
    try {
      var raw = global.localStorage.getItem(KEY);
      if (raw) data = JSON.parse(raw);
    } catch (e) {
      data = null; // プライベートウィンドウなどで読めない場合
    }
    if (!data || typeof data !== 'object') data = clone(DEFAULTS);
    // 項目が増えたときのために既定値で埋める
    data.settings = Object.assign(clone(DEFAULTS.settings), data.settings || {});
    data.dayStatus = data.dayStatus || {};
    data.bookings = data.bookings || [];
    return data;
  }

  function save(data) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      /* 保存できなくても画面は動かす */
    }
    return data;
  }

  function reset() {
    try { global.localStorage.removeItem(KEY); } catch (e) {}
    return clone(DEFAULTS);
  }

  /* ----------------------- 日付ユーティリティ ----------------------- */

  function ymd(d) {
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function parseYmd(s) {
    var p = String(s).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    return x;
  }

  function today() {
    var t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  }

  var WDAY = ['日', '月', '火', '水', '木', '金', '土'];

  function formatJp(s) {
    var d = parseYmd(s);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WDAY[d.getDay()] + '）';
  }

  /* --------------------------- 祝日判定 ---------------------------
     ブライトの reserve.js と同じ考え方。カレンダーを毎年更新しなくて
     済むように、固定祝日・ハッピーマンデー・春分秋分を式で出す。
  ---------------------------------------------------------------- */

  function nthMonday(year, month, nth) {
    var d = new Date(year, month - 1, 1);
    var shift = (8 - d.getDay()) % 7; // 最初の月曜まで
    return new Date(year, month - 1, 1 + shift + (nth - 1) * 7);
  }

  function shunbun(year) {
    return new Date(year, 2, Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)));
  }

  function shubun(year) {
    return new Date(year, 8, Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4)));
  }

  var holidayCache = {};

  function holidaysOf(year) {
    if (holidayCache[year]) return holidayCache[year];
    var map = {};
    function put(d, name) { map[ymd(d)] = name; }

    put(new Date(year, 0, 1), '元日');
    put(nthMonday(year, 1, 2), '成人の日');
    put(new Date(year, 1, 11), '建国記念の日');
    put(new Date(year, 1, 23), '天皇誕生日');
    put(shunbun(year), '春分の日');
    put(new Date(year, 3, 29), '昭和の日');
    put(new Date(year, 4, 3), '憲法記念日');
    put(new Date(year, 4, 4), 'みどりの日');
    put(new Date(year, 4, 5), 'こどもの日');
    put(nthMonday(year, 7, 3), '海の日');
    put(new Date(year, 7, 11), '山の日');
    put(nthMonday(year, 8, 3), '敬老の日');
    put(shubun(year), '秋分の日');
    put(nthMonday(year, 9, 2), 'スポーツの日');
    put(new Date(year, 10, 3), '文化の日');
    put(new Date(year, 10, 23), '勤労感謝の日');

    // 振替休日（祝日が日曜なら、次の平日）
    Object.keys(map).slice().forEach(function (key) {
      var d = parseYmd(key);
      if (d.getDay() === 0) {
        var n = addDays(d, 1);
        while (map[ymd(n)]) n = addDays(n, 1);
        map[ymd(n)] = '振替休日';
      }
    });

    // 国民の休日（祝日に挟まれた平日）
    Object.keys(map).slice().forEach(function (key) {
      var d = parseYmd(key);
      var next2 = addDays(d, 2);
      var mid = addDays(d, 1);
      if (map[ymd(next2)] && !map[ymd(mid)] && mid.getDay() !== 0) {
        map[ymd(mid)] = '国民の休日';
      }
    });

    holidayCache[year] = map;
    return map;
  }

  function holidayName(dateStr) {
    var d = parseYmd(dateStr);
    return holidaysOf(d.getFullYear())[dateStr] || null;
  }

  /* ----------------------- 受付可否・空き状況 ----------------------- */

  // 構造的に受け付けられない日か（休診曜日・祝日・臨時休診・期間外）
  function closedReason(dateStr, settings) {
    var d = parseYmd(dateStr);
    var min = addDays(today(), settings.leadDays);
    var max = addDays(today(), settings.rangeDays);
    if (d < min) return 'past';
    if (d > max) return 'range';
    if (settings.closedDates.indexOf(dateStr) !== -1) return 'temp';
    if (settings.closedWeekdays.indexOf(d.getDay()) !== -1) return 'weekday';
    if (settings.closedHolidays && holidayName(dateStr)) return 'holiday';
    return null;
  }

  // その日の時間枠（B案用）
  function slotsOf(dateStr, settings) {
    var d = parseYmd(dateStr);
    var isSat = d.getDay() === 6;
    var out = [];

    function push(start, end) {
      var s = toMin(start), e = toMin(end), step = settings.slotMinutes;
      for (var t = s; t + step <= e; t += step) out.push(toHm(t));
    }
    push(settings.amStart, settings.amEnd);
    push(settings.pmStart, isSat ? settings.satPmEnd : settings.pmEnd);
    return out;
  }

  function toMin(hm) {
    var p = hm.split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }

  function toHm(m) {
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  // 枠ごとの残り数（キャンセル済みは数えない）
  function remainingOf(dateStr, slot, data) {
    var used = data.bookings.filter(function (b) {
      return b.date === dateStr && b.slot === slot && b.status !== 'cancelled';
    }).length;
    return Math.max(0, data.settings.capacity - used);
  }

  /* その日の表示状態を返す
     'closed'  … 受付不可（休診・期間外・満枠）
     'few'     … 空き わずか／要問い合わせ
     'open'    … 受付中
     医院が dayStatus で手動上書きしていればそれを優先する。 */
  function statusOf(dateStr, data) {
    var s = data.settings;
    if (closedReason(dateStr, s)) return 'closed';

    var manual = data.dayStatus[dateStr];
    if (manual) return manual;

    if (s.mode === 'slot') {
      var slots = slotsOf(dateStr, s);
      var free = slots.reduce(function (sum, sl) { return sum + remainingOf(dateStr, sl, data); }, 0);
      if (free <= 0) return 'closed';
      if (free <= Math.max(2, Math.round(slots.length * s.capacity * 0.25))) return 'few';
      return 'open';
    }
    return 'open';
  }

  /* --------------------------- 予約の登録 --------------------------- */

  function addBooking(b) {
    var data = load();
    // 同じミリ秒に続けて登録しても重複しないよう、末尾に乱数を足す
    b.id = 'R' + Date.now().toString(36).toUpperCase()
         + Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0');
    b.createdAt = new Date().toISOString();
    b.status = 'new';
    data.bookings.unshift(b);
    save(data);
    return b;
  }

  global.ReserveStore = {
    KEY: KEY,
    DEFAULTS: DEFAULTS,
    load: load,
    save: save,
    reset: reset,
    ymd: ymd,
    parseYmd: parseYmd,
    addDays: addDays,
    today: today,
    formatJp: formatJp,
    WDAY: WDAY,
    holidayName: holidayName,
    closedReason: closedReason,
    slotsOf: slotsOf,
    remainingOf: remainingOf,
    statusOf: statusOf,
    addBooking: addBooking
  };
})(window);
