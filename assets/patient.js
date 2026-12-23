/* ------------------------------------------------------------------
   患者画面
------------------------------------------------------------------ */
(function () {
  'use strict';

  var S = window.ReserveStore;
  var data = S.load();
  var mode = data.settings.mode;      // 'day' | 'slot'
  var viewMonth = S.today();          // 表示中の月
  var picked = { date: null, slot: null, period: null };
  var entry = null;                   // 入力内容

  var $ = function (id) { return document.getElementById(id); };

  var HINTS = {
    day: 'A案は EPARK と同じ粒度です。医院は「○△×」を日ごとに決めるだけで、時間枠の在庫は持ちません。希望の時間帯は患者が選び、最終的な時間は医院が電話で調整します。',
    slot: 'B案は時間枠まで患者が選びます。残り枠が自動で減り、同じ枠は定員（デモでは2名）までしか受け付けません。そのぶん医院側で枠の設定と管理が必要になります。'
  };

  /* --------------------------- 案の切り替え --------------------------- */
  function setMode(m) {
    mode = m;
    data.settings.mode = m;
    S.save(data);
    $('tab-day').setAttribute('aria-selected', String(m === 'day'));
    $('tab-slot').setAttribute('aria-selected', String(m === 'slot'));
    $('modeHint').textContent = HINTS[m];
    picked = { date: null, slot: null, period: null };
    $('periodArea').classList.add('hide');
    $('slotArea').classList.add('hide');
    renderCalendar();
    updateNext();
  }

  $('tab-day').addEventListener('click', function () { setMode('day'); });
  $('tab-slot').addEventListener('click', function () { setMode('slot'); });

  /* --------------------------- カレンダー --------------------------- */
  function renderCalendar() {
    data = S.load();
    var y = viewMonth.getFullYear(), m = viewMonth.getMonth();
    $('calLabel').textContent = y + '年' + (m + 1) + '月';

    var first = new Date(y, m, 1);
    var last = new Date(y, m + 1, 0);
    // 月曜始まり
    var lead = (first.getDay() + 6) % 7;
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push(null);
    for (var d = 1; d <= last.getDate(); d++) cells.push(new Date(y, m, d));
    while (cells.length % 7 !== 0) cells.push(null);

    var html = '';
    for (var r = 0; r < cells.length / 7; r++) {
      html += '<tr>';
      for (var c = 0; c < 7; c++) {
        var cell = cells[r * 7 + c];
        if (!cell) { html += '<td class="empty"></td>'; continue; }
        var key = S.ymd(cell);
        var st = S.statusOf(key, data);
        var reason = S.closedReason(key, data.settings);
        var hol = S.holidayName(key);
        var mark = st === 'open' ? '○' : (st === 'few' ? '△' : (reason === 'past' || reason === 'range' ? '－' : '×'));
        var cls = c === 5 ? ' sat' : (c === 6 ? ' sun' : '');
        var dis = st === 'closed' ? ' disabled' : '';
        var sel = picked.date === key ? ' is-sel' : '';
        var title = hol ? hol : (reason === 'weekday' ? '休診日' : (reason === 'temp' ? '臨時休診' : ''));
        html += '<td class="' + cls.trim() + '">'
              + '<button type="button" class="cell' + sel + '" data-st="' + st + '" data-date="' + key + '"' + dis + '>'
              + '<span class="d">' + cell.getDate() + '</span>'
              + '<span class="mk">' + mark + '</span>'
              + (hol ? '<span class="hol">' + hol + '</span>' : '')
              + '</button></td>';
      }
      html += '</tr>';
    }
    $('calBody').innerHTML = html;

    // 前月ボタンは今月より前には戻さない
    var t = S.today();
    $('prevMonth').disabled = (y === t.getFullYear() && m === t.getMonth());
    var max = S.addDays(t, data.settings.rangeDays);
    $('nextMonth').disabled = (y === max.getFullYear() && m === max.getMonth());

    Array.prototype.forEach.call($('calBody').querySelectorAll('.cell:not([disabled])'), function (b) {
      b.addEventListener('click', function () { pickDate(b.dataset.date); });
    });
  }

  $('prevMonth').addEventListener('click', function () {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1);
    renderCalendar();
  });
  $('nextMonth').addEventListener('click', function () {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1);
    renderCalendar();
  });

  /* --------------------------- 日付を選ぶ --------------------------- */
  function pickDate(key) {
    picked.date = key;
    picked.slot = null;
    picked.period = null;
    renderCalendar();

    if (mode === 'day') {
      $('slotArea').classList.add('hide');
      $('periodArea').classList.remove('hide');
      $('periodTtl').textContent = S.formatJp(key) + '　ご希望の時間帯';
      Array.prototype.forEach.call(document.getElementsByName('period'), function (r) { r.checked = false; });
      $('periodErr').style.display = 'none';
      $('periodArea').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      $('periodArea').classList.add('hide');
      $('slotArea').classList.remove('hide');
      $('slotTtl').textContent = S.formatJp(key) + '　ご希望の時間';
      renderSlots(key);
      $('slotArea').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    updateNext();
  }

  function renderSlots(key) {
    var slots = S.slotsOf(key, data.settings);
    var am = [], pm = [];
    slots.forEach(function (s) { (Number(s.split(':')[0]) < 13 ? am : pm).push(s); });

    function group(title, list) {
      if (!list.length) return '';
      var h = '<div class="slot-group"><h4>' + title + '</h4><div class="slots">';
      list.forEach(function (s) {
        var left = S.remainingOf(key, s, data);
        var dis = left <= 0 ? ' disabled' : '';
        h += '<button type="button" class="slot" data-slot="' + s + '"' + dis + '>' + s
           + '<small>' + (left <= 0 ? '満席' : '残り' + left + '枠') + '</small></button>';
      });
      return h + '</div></div>';
    }

    $('slotWrap').innerHTML = group('午前', am) + group('午後', pm);
    Array.prototype.forEach.call($('slotWrap').querySelectorAll('.slot:not([disabled])'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call($('slotWrap').querySelectorAll('.slot'), function (x) { x.classList.remove('is-sel'); });
        b.classList.add('is-sel');
        picked.slot = b.dataset.slot;
        $('slotErr').style.display = 'none';
        updateNext();
      });
    });
  }

  Array.prototype.forEach.call(document.getElementsByName('period'), function (r) {
    r.addEventListener('change', function () {
      picked.period = r.value;
      $('periodErr').style.display = 'none';
      updateNext();
    });
  });

  function pickedText() {
    if (!picked.date) return '';
    if (mode === 'day') return S.formatJp(picked.date) + '　' + (picked.period || '');
    return S.formatJp(picked.date) + '　' + (picked.slot || '') + '〜';
  }

  function updateNext() {
    var ok = !!picked.date && (mode === 'day' ? !!picked.period : !!picked.slot);
    $('toStep2').disabled = !ok;
    $('pickedLabel').textContent = ok
      ? 'ご希望日時：' + pickedText()
      : (picked.date ? (mode === 'day' ? '時間帯をお選びください' : 'ご希望の時間をお選びください') : 'まずカレンダーから日にちを選んでください');
  }

  /* --------------------------- 画面の切り替え --------------------------- */
  function goStep(n) {
    [1, 2, 3, 4].forEach(function (i) { $('step' + i).classList.toggle('hide', i !== n); });
    Array.prototype.forEach.call($('steps').children, function (li, i) {
      li.classList.toggle('is-now', i === n - 1);
    });
    document.querySelector('.mode-tabs').classList.toggle('hide', n !== 1);
    $('modeHint').classList.toggle('hide', n !== 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $('toStep2').addEventListener('click', function () {
    $('pickedEcho').textContent = pickedText();
    goStep(2);
  });
  $('backTo1').addEventListener('click', function () { goStep(1); });
  $('backTo2').addEventListener('click', function () { goStep(2); });

  /* --------------------------- 入力チェック --------------------------- */
  function setErr(id, on, msg) {
    var f = $(id);
    f.classList.toggle('has-err', on);
    if (msg) f.querySelector('.err').textContent = msg;
    return !on;
  }

  $('rsvForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var ok = true;
    ok = setErr('f-name', !$('name').value.trim()) && ok;
    ok = setErr('f-kana', !$('kana').value.trim()) && ok;
    ok = setErr('f-tel', !/^[0-9\-+() ]{10,}$/.test($('tel').value.trim())) && ok;
    var mail = $('email').value.trim();
    ok = setErr('f-email', mail !== '' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) && ok;
    ok = setErr('f-agree', !$('agree').checked) && ok;
    if (!ok) {
      var first = document.querySelector('.fld.has-err');
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    entry = {
      date: picked.date,
      slot: mode === 'slot' ? picked.slot : null,
      period: mode === 'day' ? picked.period : null,
      mode: mode,
      visitType: document.querySelector('input[name="visitType"]:checked').value,
      name: $('name').value.trim(),
      kana: $('kana').value.trim(),
      tel: $('tel').value.trim(),
      email: mail,
      birth: $('birth').value,
      menu: $('menu').value,
      message: $('message').value.trim()
    };

    var rows = [
      ['ご希望日時', pickedText()],
      ['ご来院区分', entry.visitType],
      ['お名前', entry.name],
      ['フリガナ', entry.kana],
      ['お電話番号', entry.tel],
      ['メールアドレス', entry.email || '（未入力）'],
      ['生年月日', entry.birth || '（未入力）'],
      ['ご相談内容', entry.menu || '（未選択）'],
      ['ご要望', entry.message || '（未入力）']
    ];
    $('confirmTable').innerHTML = rows.map(function (r) {
      return '<tr><th>' + r[0] + '</th><td>' + escapeHtml(r[1]) + '</td></tr>';
    }).join('');
    goStep(3);
  });

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    }).replace(/\n/g, '<br>');
  }

  /* --------------------------- 送信 --------------------------- */
  $('doSubmit').addEventListener('click', function () {
    var saved = S.addBooking(entry);
    $('doneId').textContent = saved.id;
    $('doneWhen').textContent = pickedText();
    data = S.load();
    goStep(4);
  });

  $('again').addEventListener('click', function () {
    picked = { date: null, slot: null, period: null };
    $('rsvForm').reset();
    $('periodArea').classList.add('hide');
    $('slotArea').classList.add('hide');
    data = S.load();
    renderCalendar();
    updateNext();
    goStep(1);
  });

  /* --------------------------- 初期化 --------------------------- */
  setMode(mode);
})();
