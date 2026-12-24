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
      notifyEmail: 'reserve@example.com',
      clinicName: 'かすや歯科医院',
      clinicTel: '052-851-3788',
      mailTemplates: {
        ack: {
          label: '受付の自動返信（患者さんへ）',
          when: 'お申し込みを送信した直後に送られます',
          subject: '【{{医院名}}】WEB予約のお申し込みを受け付けました',
          body: '{{お名前}} 様\n\n'
            + 'このたびは{{医院名}}へご予約のお申し込みをいただき、ありがとうございます。\n'
            + '下記の内容で承りました。\n\n'
            + '　受付番号　：{{受付番号}}\n'
            + '　ご希望日時：{{ご希望}}\n'
            + '　ご相談内容：{{ご相談内容}}\n\n'
            + '※この時点ではご予約は確定しておりません。\n'
            + '　内容を確認のうえ、診療時間内に改めてご連絡いたします。\n\n'
            + 'お急ぎの場合、痛みが強い場合は、お手数ですがお電話にてご連絡ください。\n\n'
            + '--------------------------------\n'
            + '{{医院名}}\n'
            + '電話 {{医院電話}}\n'
            + '--------------------------------'
        },
        confirm: {
          label: '確定のご連絡（患者さんへ）',
          when: '管理画面で来院日時を確定したときに送られます',
          subject: '【{{医院名}}】ご予約が確定しました（{{確定日時}}）',
          body: '{{お名前}} 様\n\n'
            + 'ご予約が確定しましたので、お知らせいたします。\n\n'
            + '　ご来院日時：{{確定日時}}\n'
            + '　受付番号　：{{受付番号}}\n\n'
            + 'ご来院の際は、保険証をお持ちください。\n'
            + 'お薬を飲んでいらっしゃる方は、お薬手帳もあわせてお持ちください。\n\n'
            + 'ご都合が悪くなった場合は、お早めにお電話にてご連絡いただけますと助かります。\n\n'
            + '--------------------------------\n'
            + '{{医院名}}\n'
            + '電話 {{医院電話}}\n'
            + '--------------------------------'
        },
        notify: {
          label: '申し込みの通知（医院へ）',
          when: 'お申し込みが入ったときに医院のメールアドレスへ送られます',
          subject: '【WEB予約】{{お名前}} 様／{{ご希望}}',
          body: 'WEB予約のお申し込みが入りました。\n\n'
            + '　受付番号　：{{受付番号}}\n'
            + '　お名前　　：{{お名前}}（{{フリガナ}}）\n'
            + '　ご来院区分：{{来院区分}}\n'
            + '　ご希望日時：{{ご希望}}\n'
            + '　お電話　　：{{電話番号}}\n'
            + '　メール　　：{{メールアドレス}}\n'
            + '　ご相談内容：{{ご相談内容}}\n'
            + '　ご要望・メモ：\n'
            + '{{メモ}}\n\n'
            + '管理画面で内容を確認し、来院日時を確定してください。'
        }
      }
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
    // 文面は種類ごとに既定値へ重ねる（説明文は常に既定のものを使う）
    var tpl = clone(DEFAULTS.settings.mailTemplates);
    Object.keys(tpl).forEach(function (k) {
      var saved = (data.settings.mailTemplates || {})[k];
      if (saved) {
        if (typeof saved.subject === 'string') tpl[k].subject = saved.subject;
        if (typeof saved.body === 'string') tpl[k].body = saved.body;
      }
    });
    data.settings.mailTemplates = tpl;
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

  /* ------------------------- メールの文面 -------------------------
     本番では WordPress 側で同じ差し込みをして wp_mail で送る。
  ---------------------------------------------------------------- */

  var MAIL_TAGS = [
    '{{医院名}}', '{{医院電話}}', '{{お名前}}', '{{フリガナ}}', '{{受付番号}}',
    '{{ご希望}}', '{{確定日時}}', '{{ご相談内容}}', '{{来院区分}}',
    '{{電話番号}}', '{{メールアドレス}}', '{{メモ}}'
  ];

  // 患者が申し込んだ内容（あくまで希望）
  function wishTextOf(b) {
    if (b.slot) return formatJp(b.date) + '　' + b.slot + '〜';
    if (b.anytime) return formatJp(b.date) + '　時間おまかせ';
    var t = '第1希望 ' + (b.time1 || '—');
    if (b.time2) t += '／第2希望 ' + b.time2;
    return formatJp(b.date) + '　' + t;
  }

  // 医院が確定した日時。確定するまでは空
  function confirmedTextOf(b, override) {
    var v = override || b.confirmedAt;
    if (!v) return '';
    var p = v.split(' ');
    return formatJp(p[0]) + '　' + p[1] + '〜';
  }

  // 差し込みタグを実際の値に置き換える
  function fillTemplate(text, b, settings, confirmOverride) {
    var map = {
      '医院名': settings.clinicName,
      '医院電話': settings.clinicTel,
      'お名前': b.name,
      'フリガナ': b.kana,
      '受付番号': b.id,
      'ご希望': wishTextOf(b),
      '確定日時': confirmedTextOf(b, confirmOverride) || '（未確定）',
      'ご相談内容': b.menu || '（未選択）',
      '来院区分': b.visitType,
      '電話番号': b.tel,
      'メールアドレス': b.email || '（未入力）',
      'メモ': (b.message && b.message.trim()) ? b.message : '（記載なし）'
    };
    return String(text).replace(/\{\{([^{}]+)\}\}/g, function (m, key) {
      var k = key.trim();
      return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : m;
    });
  }

  global.ReserveStore = {
    MAIL_TAGS: MAIL_TAGS,
    wishTextOf: wishTextOf,
    confirmedTextOf: confirmedTextOf,
    fillTemplate: fillTemplate,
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
