/* ------------------------------------------------------------------
   医院側の管理画面
------------------------------------------------------------------ */
(function () {
  'use strict';

  var S = window.ReserveStore;
  var data = S.load();
  var viewMonth = S.today();
  var filter = 'all';
  var openRow = null;

  var $ = function (id) { return document.getElementById(id); };

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function whenText(b) {
    if (b.slot) return S.formatJp(b.date) + ' ' + b.slot + '〜';
    return S.formatJp(b.date) + ' ' + (b.period || '');
  }

  function statusTag(st) {
    if (st === 'confirmed') return '<span class="tag confirmed">確定済み</span>';
    if (st === 'cancelled') return '<span class="tag cancelled">キャンセル</span>';
    return '<span class="tag new">未対応</span>';
  }

  function receivedText(iso) {
    var d = new Date(iso);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* --------------------------- タブ --------------------------- */
  Array.prototype.forEach.call(document.querySelectorAll('.adm-nav button'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.adm-nav button'), function (x) {
        x.setAttribute('aria-selected', String(x === b));
      });
      ['dash', 'list', 'cal', 'set'].forEach(function (p) {
        $('pane-' + p).classList.toggle('hide', p !== b.dataset.pane);
      });
      if (b.dataset.pane === 'cal') renderAdminCal();
      if (b.dataset.pane === 'set') fillSettings();
      window.scrollTo(0, 0);
    });
  });

  /* --------------------------- ダッシュボード --------------------------- */
  function renderDash() {
    data = S.load();
    var all = data.bookings;
    var todayStr = S.ymd(new Date());
    $('kNew').textContent = all.filter(function (b) { return b.status === 'new'; }).length;
    $('kToday').textContent = all.filter(function (b) { return b.createdAt.slice(0, 10) === todayStr; }).length;
    $('kConfirmed').textContent = all.filter(function (b) { return b.status === 'confirmed'; }).length;
    $('kAll').textContent = all.length;

    var n = Number($('kNew').textContent);
    $('navBadge').textContent = n;
    $('navBadge').classList.toggle('hide', n === 0);

    var rows = all.slice(0, 5);
    if (!rows.length) {
      $('recentTable').innerHTML = '<tbody><tr><td style="color:#6b7280">まだ申し込みはありません。'
        + '<a href="patient.html">患者側の画面</a>から試しに送ってみてください。</td></tr></tbody>';
      return;
    }
    $('recentTable').innerHTML =
      '<thead><tr><th>受付</th><th>希望日時</th><th>お名前</th><th>区分</th><th>状態</th></tr></thead><tbody>'
      + rows.map(function (b) {
        return '<tr><td class="nowrap">' + receivedText(b.createdAt) + '</td>'
          + '<td class="nowrap">' + escapeHtml(whenText(b)) + '</td>'
          + '<td>' + escapeHtml(b.name) + '</td>'
          + '<td class="nowrap">' + (b.visitType.indexOf('初') === 0 ? '<span class="tag first">初診</span>' : '<span class="tag repeat">再診</span>') + '</td>'
          + '<td class="nowrap">' + statusTag(b.status) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  /* --------------------------- 予約一覧 --------------------------- */
  function renderList() {
    data = S.load();
    var rows = data.bookings.filter(function (b) { return filter === 'all' || b.status === filter; });

    if (!rows.length) {
      $('listTable').innerHTML = '<tbody><tr><td style="color:#6b7280">該当する申し込みはありません。</td></tr></tbody>';
      return;
    }

    var html = '<thead><tr><th>受付</th><th>受付番号</th><th>希望日時</th><th>お名前</th><th>区分</th>'
      + '<th>連絡先</th><th>状態</th><th>操作</th></tr></thead><tbody>';

    rows.forEach(function (b) {
      html += '<tr data-id="' + b.id + '">'
        + '<td class="nowrap">' + receivedText(b.createdAt) + '</td>'
        + '<td class="nowrap"><button type="button" class="btn-s gray js-detail">' + b.id + '</button></td>'
        + '<td class="nowrap">' + escapeHtml(whenText(b)) + '</td>'
        + '<td>' + escapeHtml(b.name) + '<br><small style="color:#6b7280">' + escapeHtml(b.kana) + '</small></td>'
        + '<td class="nowrap">' + (b.visitType.indexOf('初') === 0 ? '<span class="tag first">初診</span>' : '<span class="tag repeat">再診</span>') + '</td>'
        + '<td class="nowrap"><a href="tel:' + escapeHtml(b.tel) + '">' + escapeHtml(b.tel) + '</a>'
        + (b.email ? '<br><small style="color:#6b7280">' + escapeHtml(b.email) + '</small>' : '') + '</td>'
        + '<td class="nowrap">' + statusTag(b.status) + '</td>'
        + '<td class="nowrap">'
        + (b.status !== 'confirmed' ? '<button type="button" class="btn-s solid js-confirm">確定にする</button> ' : '')
        + (b.status !== 'cancelled' ? '<button type="button" class="btn-s gray js-cancel">キャンセル</button>' : '')
        + '</td></tr>';

      if (openRow === b.id) {
        html += '<tr class="detail-row"><td colspan="8"><dl>'
          + '<dt>ご相談内容</dt><dd>' + escapeHtml(b.menu || '（未選択）') + '</dd>'
          + '<dt>生年月日</dt><dd>' + escapeHtml(b.birth || '（未入力）') + '</dd>'
          + '<dt>ご要望</dt><dd>' + escapeHtml(b.message || '（未入力）') + '</dd>'
          + '<dt>申込方式</dt><dd>' + (b.mode === 'slot' ? 'B案（時間枠を選択）' : 'A案（日にち＋時間帯）') + '</dd>'
          + '</dl></td></tr>';
      }
    });

    $('listTable').innerHTML = html + '</tbody>';

    Array.prototype.forEach.call($('listTable').querySelectorAll('tr[data-id]'), function (tr) {
      var id = tr.dataset.id;
      var det = tr.querySelector('.js-detail');
      if (det) det.addEventListener('click', function () {
        openRow = (openRow === id) ? null : id;
        renderList();
      });
      var c = tr.querySelector('.js-confirm');
      if (c) c.addEventListener('click', function () { setStatus(id, 'confirmed'); });
      var x = tr.querySelector('.js-cancel');
      if (x) x.addEventListener('click', function () { setStatus(id, 'cancelled'); });
    });
  }

  function setStatus(id, st) {
    data = S.load();
    data.bookings.forEach(function (b) { if (b.id === id) b.status = st; });
    S.save(data);
    renderList();
    renderDash();
    toast(st === 'confirmed' ? '確定にしました（本番ではここで確定の連絡を送れます）' : 'キャンセルにしました');
  }

  $('filterStatus').addEventListener('change', function () {
    filter = this.value;
    openRow = null;
    renderList();
  });

  /* --------------------------- 受付状況カレンダー --------------------------- */
  function renderAdminCal() {
    data = S.load();
    var y = viewMonth.getFullYear(), m = viewMonth.getMonth();
    $('aCalLabel').textContent = y + '年' + (m + 1) + '月';

    var first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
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
        var reason = S.closedReason(key, data.settings);
        var st = S.statusOf(key, data);
        var manual = !!data.dayStatus[key];
        var mark = st === 'open' ? '○' : (st === 'few' ? '△' : '×');
        var sub = '';
        if (reason === 'weekday') sub = '休診日';
        else if (reason === 'holiday') sub = S.holidayName(key);
        else if (reason === 'temp') sub = '臨時休診';
        else if (reason === 'past') sub = '受付期間前';
        else if (reason === 'range') sub = '受付期間外';
        else if (manual) sub = '手動';
        else {
          var cnt = data.bookings.filter(function (b) { return b.date === key && b.status !== 'cancelled'; }).length;
          sub = cnt ? cnt + '件' : '';
        }
        var cls = (c === 5 ? 'sat' : (c === 6 ? 'sun' : ''));
        var dis = reason ? ' disabled' : '';
        html += '<td class="' + cls + '">'
          + '<button type="button" class="cell' + (manual ? ' manual' : '') + '" data-st="' + st + '" data-date="' + key + '"' + dis + '>'
          + '<span class="d">' + cell.getDate() + '</span>'
          + '<span class="mk">' + mark + '</span>'
          + '<span class="st">' + sub + '</span>'
          + '</button></td>';
      }
      html += '</tr>';
    }
    $('aCalBody').innerHTML = html;

    var t = S.today();
    $('aPrev').disabled = (y === t.getFullYear() && m === t.getMonth());

    Array.prototype.forEach.call($('aCalBody').querySelectorAll('.cell:not([disabled])'), function (b) {
      b.addEventListener('click', function () { cycleStatus(b.dataset.date); });
    });

    renderTempList();
  }

  // ○ → △ → × → 自動（手動指定を解除）
  function cycleStatus(key) {
    data = S.load();
    var cur = data.dayStatus[key];
    if (!cur) data.dayStatus[key] = 'open';
    else if (cur === 'open') data.dayStatus[key] = 'few';
    else if (cur === 'few') data.dayStatus[key] = 'closed';
    else delete data.dayStatus[key];
    S.save(data);
    renderAdminCal();
  }

  $('aPrev').addEventListener('click', function () {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1);
    renderAdminCal();
  });
  $('aNext').addEventListener('click', function () {
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1);
    renderAdminCal();
  });

  /* --------------------------- 臨時休診日 --------------------------- */
  function renderTempList() {
    var list = data.settings.closedDates.slice().sort();
    $('tempList').innerHTML = list.length
      ? list.map(function (d) {
          return '<span class="chip">' + S.formatJp(d) + '<button type="button" data-d="' + d + '" aria-label="削除">×</button></span>';
        }).join('')
      : '<span style="font-size:13px;color:#6b7280">まだ登録はありません</span>';

    Array.prototype.forEach.call($('tempList').querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        data = S.load();
        data.settings.closedDates = data.settings.closedDates.filter(function (x) { return x !== b.dataset.d; });
        S.save(data);
        renderAdminCal();
        toast('臨時休診日から外しました');
      });
    });
  }

  $('addTemp').addEventListener('click', function () {
    var v = $('tempDate').value;
    if (!v) { toast('日付を選んでください'); return; }
    data = S.load();
    if (data.settings.closedDates.indexOf(v) === -1) data.settings.closedDates.push(v);
    S.save(data);
    $('tempDate').value = '';
    renderAdminCal();
    toast('臨時休診日に追加しました');
  });

  /* --------------------------- 設定 --------------------------- */
  function fillSettings() {
    data = S.load();
    var s = data.settings;
    Array.prototype.forEach.call(document.getElementsByName('sMode'), function (r) { r.checked = (r.value === s.mode); });

    $('wdPick').innerHTML = S.WDAY.map(function (w, i) {
      return '<label><input type="checkbox" value="' + i + '"' + (s.closedWeekdays.indexOf(i) !== -1 ? ' checked' : '') + '>' + w + '</label>';
    }).join('');

    $('sHoliday').checked = s.closedHolidays;
    $('sAmStart').value = s.amStart;
    $('sAmEnd').value = s.amEnd;
    $('sPmStart').value = s.pmStart;
    $('sPmEnd').value = s.pmEnd;
    $('sSatPmEnd').value = s.satPmEnd;
    $('sLead').value = s.leadDays;
    $('sRange').value = s.rangeDays;
    $('sSlot').value = s.slotMinutes;
    $('sCap').value = s.capacity;
    $('sMail').value = s.notifyEmail;
  }

  $('saveSet').addEventListener('click', function () {
    data = S.load();
    var s = data.settings;
    s.mode = document.querySelector('input[name="sMode"]:checked').value;
    s.closedWeekdays = Array.prototype.filter.call($('wdPick').querySelectorAll('input'), function (c) { return c.checked; })
      .map(function (c) { return Number(c.value); });
    s.closedHolidays = $('sHoliday').checked;
    s.amStart = $('sAmStart').value || s.amStart;
    s.amEnd = $('sAmEnd').value || s.amEnd;
    s.pmStart = $('sPmStart').value || s.pmStart;
    s.pmEnd = $('sPmEnd').value || s.pmEnd;
    s.satPmEnd = $('sSatPmEnd').value || s.satPmEnd;
    s.leadDays = Number($('sLead').value);
    s.rangeDays = Number($('sRange').value);
    s.slotMinutes = Number($('sSlot').value);
    s.capacity = Number($('sCap').value);
    s.notifyEmail = $('sMail').value;
    S.save(data);
    toast('設定を保存しました。患者側の画面に反映されます');
  });

  $('revertSet').addEventListener('click', function () {
    fillSettings();
    toast('変更を取り消しました');
  });

  /* --------------------------- デモ操作 --------------------------- */
  $('seedBtn').addEventListener('click', function () {
    data = S.load();
    var base = S.addDays(S.today(), 2);
    function nextOpen(d) {
      for (var i = 0; i < 30; i++) {
        var k = S.ymd(S.addDays(d, i));
        if (!S.closedReason(k, data.settings)) return k;
      }
      return S.ymd(d);
    }
    var d1 = nextOpen(base);
    var d2 = nextOpen(S.addDays(S.parseYmd(d1), 1));
    var d3 = nextOpen(S.addDays(S.parseYmd(d2), 1));

    var samples = [
      { date: d1, slot: null, period: '午前（09:30〜12:30）', mode: 'day', visitType: '初めて（初診）',
        name: '山田　花子', kana: 'ヤマダ　ハナコ', tel: '090-1234-5678', email: 'hanako@example.com',
        birth: '1978-04-12', menu: 'インプラントの相談',
        message: '右下の奥歯を失ってそのままにしています。費用もあわせて相談したいです。' },
      { date: d2, slot: '14:00', period: null, mode: 'slot', visitType: '2回目以降（再診）',
        name: '鈴木　一郎', kana: 'スズキ　イチロウ', tel: '052-000-1111', email: '',
        birth: '', menu: 'クリーニング・定期検診', message: '' },
      { date: d3, slot: null, period: 'どちらでも可', mode: 'day', visitType: '初めて（初診）',
        name: '佐藤　美咲', kana: 'サトウ　ミサキ', tel: '080-9876-5432', email: 'misaki@example.com',
        birth: '1991-11-03', menu: 'むし歯・歯の痛み', message: '昨日から痛みがあります。なるべく早く診ていただきたいです。' }
    ];
    samples.forEach(function (s) { S.addBooking(s); });
    data = S.load();
    renderDash();
    renderList();
    toast('サンプルを3件追加しました');
  });

  $('resetBtn').addEventListener('click', function () {
    data = S.reset();
    S.save(data);
    openRow = null;
    viewMonth = S.today();
    renderDash();
    renderList();
    fillSettings();
    toast('初期状態に戻しました');
  });

  /* --------------------------- 初期化 --------------------------- */
  renderDash();
  renderList();
  fillSettings();
})();
