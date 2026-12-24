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
  var confirmingId = null;   // 確定時刻を入力中の予約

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

  var wishText = S.wishTextOf;
  var confirmedText = S.confirmedTextOf;

  /* 確定時刻の初期値（第1希望、B案は選ばれた枠） */
  function defaultConfirmTime(b) {
    if (b.confirmedAt) return b.confirmedAt.split(' ');
    return [b.date, b.slot || b.time1 || data.settings.amStart];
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
  var PANES = ['dash', 'list', 'cal', 'mail', 'set'];

  function showPane(name) {
    // 編集途中の文面を失わないよう、タブを移る前に控えておく
    if (tplDraft && $('tplBody')) stashTpl();

    Array.prototype.forEach.call(document.querySelectorAll('.adm-nav button'), function (x) {
      x.setAttribute('aria-selected', String(x.dataset.pane === name));
    });
    PANES.forEach(function (p) {
      $('pane-' + p).classList.toggle('hide', p !== name);
    });
    // 他のタブでの変更を拾うため、開くたびに描き直す
    if (name === 'dash') renderDash();
    if (name === 'list') renderList();
    if (name === 'cal') renderAdminCal();
    if (name === 'mail' || name === 'set') fillSettings();
    window.scrollTo(0, 0);
  }

  Array.prototype.forEach.call(document.querySelectorAll('.adm-nav button'), function (b) {
    b.addEventListener('click', function () { showPane(b.dataset.pane); });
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
      '<thead><tr><th>受付</th><th>ご希望</th><th>確定日時</th><th>お名前</th><th>区分</th><th>状態</th></tr></thead><tbody>'
      + rows.map(function (b) {
        var conf = confirmedText(b);
        return '<tr><td class="nowrap">' + receivedText(b.createdAt) + '</td>'
          + '<td class="nowrap">' + escapeHtml(wishText(b))
          + (b.message && b.message.trim() ? ' <span class="tag memo">メモ</span>' : '') + '</td>'
          + '<td class="nowrap">' + (conf ? '<strong>' + escapeHtml(conf) + '</strong>' : '<span style="color:#b0b7bf">未定</span>') + '</td>'
          + '<td class="nowrap">' + escapeHtml(b.name) + '</td>'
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

    var COLS = 9;
    var html = '<thead><tr><th>受付</th><th>受付番号</th><th>ご希望</th><th>確定日時</th><th>お名前</th><th>区分</th>'
      + '<th>連絡先</th><th>状態</th><th>操作</th></tr></thead><tbody>';

    rows.forEach(function (b) {
      var conf = confirmedText(b);
      html += '<tr data-id="' + b.id + '">'
        + '<td class="nowrap">' + receivedText(b.createdAt) + '</td>'
        + '<td class="nowrap"><button type="button" class="btn-s gray js-detail">' + b.id + '</button></td>'
        + '<td class="nowrap">' + escapeHtml(wishText(b))
        + (b.message && b.message.trim() ? ' <span class="tag memo">メモ</span>' : '') + '</td>'
        + '<td class="nowrap">' + (conf
            ? '<strong>' + escapeHtml(conf) + '</strong>'
            : '<span style="color:#b0b7bf">未定</span>') + '</td>'
        + '<td class="nowrap">' + escapeHtml(b.name) + '<br><small style="color:#6b7280">' + escapeHtml(b.kana) + '</small></td>'
        + '<td class="nowrap">' + (b.visitType.indexOf('初') === 0 ? '<span class="tag first">初診</span>' : '<span class="tag repeat">再診</span>') + '</td>'
        + '<td class="nowrap"><a href="tel:' + escapeHtml(b.tel) + '">' + escapeHtml(b.tel) + '</a>'
        + (b.email
            ? '<br><small style="color:#6b7280">' + escapeHtml(b.email) + '</small>'
            : '<br><span class="tag telonly">メールなし・電話のみ</span>') + '</td>'
        + '<td class="nowrap">' + statusTag(b.status)
        + ((b.mailSubject || b.mailBody) ? '<br><span class="tag custom">文面を個別変更</span>' : '') + '</td>'
        + '<td class="nowrap">'
        + (b.status !== 'confirmed' ? '<button type="button" class="btn-s solid js-confirm">確定にする</button> ' : '<button type="button" class="btn-s js-confirm">日時を変更</button> ')
        + (b.status !== 'cancelled' ? '<button type="button" class="btn-s gray js-cancel">キャンセル</button>' : '')
        + '</td></tr>';

      // 確定時刻の入力欄。日時を決めるのに要る情報をここに揃える
      if (confirmingId === b.id) {
        var def = defaultConfirmTime(b);
        var hasMemo = !!(b.message && b.message.trim());
        var isCustom = !!(b.mailBody || b.mailSubject);
        html += '<tr class="confirm-row" data-cid="' + b.id + '"><td colspan="' + COLS + '">'
          + '<div class="confirm-edit">'

          + '<div class="ce-info"><dl>'
          + '<dt>ご希望</dt><dd>' + escapeHtml(wishText(b))
          + (b.anytime ? ' <span class="tag anytime-tag">時間の指定なし</span>' : '') + '</dd>'
          + '<dt>ご来院区分</dt><dd>' + escapeHtml(b.visitType) + '</dd>'
          + '<dt>ご相談内容</dt><dd>' + (b.menu
              ? '<strong>' + escapeHtml(b.menu) + '</strong>'
              : '<span class="none">（未選択）</span>') + '</dd>'
          + '<dt>ご要望・メモ</dt><dd>'
          + (hasMemo
              ? '<div class="ce-memo">' + escapeHtml(b.message).replace(/\n/g, '<br>') + '</div>'
              : '<span class="none">（記載なし）</span>') + '</dd>'
          + '</dl>'
          + (b.anytime && hasMemo
              ? '<p class="ce-alert">時間の指定はありませんが、メモに記載があります。時間のご希望が書かれていないかご確認ください。</p>'
              : '')
          + '</div>'

          + '<div class="ce-form">'
          + '<strong>来院日時を確定します</strong>'
          + '<input type="date" class="js-cdate" value="' + def[0] + '">'
          + '<input type="time" class="js-ctime" value="' + def[1] + '" step="300">'
          + '<button type="button" class="btn-s solid js-cok">この日時で確定</button>'
          + '<button type="button" class="btn-s gray js-ccancel">やめる</button>'
          + '</div>'

          // 確定したときに実際に送られる文面。メールが無い方は読み上げ用として出す
          + '<div class="ce-mail">'
          + (b.email
              ? '<p class="ce-mail-head ok">確定すると、この内容が <strong>' + escapeHtml(b.email) + '</strong> に送られます'
                + (isCustom ? ' <span class="tag custom">この方だけ変更済み</span>' : '') + '</p>'
              : '<p class="ce-mail-head ng">メールアドレスのご登録がありません。'
                + '<strong><a href="tel:' + escapeHtml(b.tel) + '">' + escapeHtml(b.tel) + '</a></strong> へお電話し、下記の内容をお伝えください</p>')

          // 読むだけの表示
          + '<div class="ce-mail-box js-mread">'
          + '<div class="ce-mail-subj js-msubj"></div>'
          + '<pre class="ce-mail-body js-mbody"></pre>'
          + '</div>'

          // この方だけ書き換えるとき
          + '<div class="ce-mail-box ce-mail-edit hide js-medit-box">'
          + '<div class="ce-mail-subj"><input type="text" class="js-esubj" aria-label="件名"></div>'
          + '<textarea class="js-ebody" rows="14" spellcheck="false" aria-label="本文"></textarea>'
          + '</div>'

          + '<p class="ce-stale hide js-mstale">来院日時を変えました。この方だけの文面は自動では変わりません。'
          + '<button type="button" class="link-btn js-mrebuild">いまの日時で作り直す</button></p>'

          + '<p class="ce-mail-actions">'
          + '<button type="button" class="btn-s js-medit">この方だけ文面を変える</button>'
          + '<button type="button" class="btn-s gray js-mcancel hide">編集をやめる</button>'
          + '<button type="button" class="btn-s gray js-mreset' + (isCustom ? '' : ' hide') + '">もとの文面に戻す</button>'
          + '<button type="button" class="btn-s gray js-gomail">すべての方の文面を変える</button>'
          + '</p>'
          + '<p class="note">「この方だけ文面を変える」で書き換えた内容は、この申し込みにだけ使われます。'
          + 'ほかの方の文面は変わりません。</p>'
          + '</div>'
          + '</div></td></tr>';
      }

      if (openRow === b.id) {
        html += '<tr class="detail-row"><td colspan="' + COLS + '"><dl>'
          + '<dt>ご相談内容</dt><dd>' + escapeHtml(b.menu || '（未選択）') + '</dd>'
          + '<dt>生年月日</dt><dd>' + escapeHtml(b.birth || '（未入力）') + '</dd>'
          + '<dt>ご要望</dt><dd>' + escapeHtml(b.message || '（未入力）') + '</dd>'
          + '<dt>申込方式</dt><dd>' + (b.mode === 'slot' ? 'B案（時間枠を選択）' : 'A案（日にち＋希望時間）') + '</dd>'
          + ((b.mailSubject || b.mailBody)
              ? '<dt>この方への文面</dt><dd><div class="ce-mail-box" style="max-width:620px">'
                + '<div class="ce-mail-subj">件名：' + escapeHtml(b.mailSubject || '') + '</div>'
                + '<pre class="ce-mail-body">' + escapeHtml(b.mailBody || '') + '</pre></div></dd>'
              : '')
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
      if (c) c.addEventListener('click', function () {
        confirmingId = (confirmingId === id) ? null : id;
        renderList();
      });
      var x = tr.querySelector('.js-cancel');
      if (x) x.addEventListener('click', function () { setStatus(id, 'cancelled'); });
    });

    var box = $('listTable').querySelector('.confirm-row');
    if (box) {
      var cid = box.dataset.cid;
      var target = data.bookings.filter(function (x) { return x.id === cid; })[0];
      var dEl = box.querySelector('.js-cdate');
      var tEl = box.querySelector('.js-ctime');

      var editing = false;

      function whenNow() {
        return (dEl.value && tEl.value) ? dEl.value + ' ' + tEl.value : null;
      }

      // テンプレートから組み立てた文面
      function fromTemplate() {
        var tpl = data.settings.mailTemplates.confirm;
        var when = whenNow();
        return {
          subject: S.fillTemplate(tpl.subject, target, data.settings, when),
          body: S.fillTemplate(tpl.body, target, data.settings, when)
        };
      }

      // 実際に使う文面（この方だけの変更があればそちらを優先）
      function currentMail() {
        var t = fromTemplate();
        return {
          subject: target.mailSubject != null ? target.mailSubject : t.subject,
          body: target.mailBody != null ? target.mailBody : t.body
        };
      }

      function refreshMail() {
        var m = currentMail();
        box.querySelector('.js-msubj').textContent = '件名：' + m.subject;
        box.querySelector('.js-mbody').textContent = m.body;
      }

      // 日時を変えたとき。この方だけの文面は古い日時のまま残るので知らせる
      function onDateTimeChange() {
        if (target.mailSubject != null || target.mailBody != null || editing) {
          box.querySelector('.js-mstale').classList.remove('hide');
        } else {
          refreshMail();
        }
      }

      function setEditing(on) {
        editing = on;
        box.querySelector('.js-mread').classList.toggle('hide', on);
        box.querySelector('.js-medit-box').classList.toggle('hide', !on);
        box.querySelector('.js-medit').classList.toggle('hide', on);
        box.querySelector('.js-mcancel').classList.toggle('hide', !on);
        if (on) {
          var m = currentMail();
          box.querySelector('.js-esubj').value = m.subject;
          box.querySelector('.js-ebody').value = m.body;
          box.querySelector('.js-ebody').focus();
        }
      }

      refreshMail();
      dEl.addEventListener('change', onDateTimeChange);
      tEl.addEventListener('change', onDateTimeChange);
      tEl.addEventListener('input', onDateTimeChange);

      box.querySelector('.js-medit').addEventListener('click', function () { setEditing(true); });

      box.querySelector('.js-mcancel').addEventListener('click', function () {
        setEditing(false);
        box.querySelector('.js-mstale').classList.add('hide');
        refreshMail();
      });

      // いまの日時でテンプレートから作り直す
      box.querySelector('.js-mrebuild').addEventListener('click', function () {
        var t = fromTemplate();
        if (editing) {
          box.querySelector('.js-esubj').value = t.subject;
          box.querySelector('.js-ebody').value = t.body;
        } else {
          target.mailSubject = t.subject;
          target.mailBody = t.body;
          refreshMail();
        }
        box.querySelector('.js-mstale').classList.add('hide');
        toast('いまの日時で文面を作り直しました');
      });

      // この方だけの変更を捨てて、おおもとの文面に戻す
      box.querySelector('.js-mreset').addEventListener('click', function () {
        data = S.load();
        data.bookings.forEach(function (x) {
          if (x.id === cid) { x.mailSubject = null; x.mailBody = null; }
        });
        S.save(data);
        renderList();
        toast('おおもとの文面に戻しました');
      });

      box.querySelector('.js-gomail').addEventListener('click', function () {
        showPane('mail');
        tplKey = 'confirm';
        renderTplTabs();
        loadTpl();
      });

      box.querySelector('.js-ccancel').addEventListener('click', function () {
        confirmingId = null;
        renderList();
      });
      box.querySelector('.js-cok').addEventListener('click', function () {
        var d = dEl.value, t = tEl.value;
        if (!d || !t) { toast('日付と時刻を入れてください'); return; }
        var custom = null;
        if (editing) {
          custom = {
            subject: box.querySelector('.js-esubj').value,
            body: box.querySelector('.js-ebody').value
          };
        }
        confirmBooking(cid, d + ' ' + t, !!target.email, custom);
      });
    }
  }

  function confirmBooking(id, when, hasMail, custom) {
    data = S.load();
    data.bookings.forEach(function (b) {
      if (b.id === id) {
        b.confirmedAt = when;
        b.date = when.split(' ')[0];   // 日付が変わった場合も追従させる
        b.status = 'confirmed';
        if (custom) {                  // この方だけの文面
          b.mailSubject = custom.subject;
          b.mailBody = custom.body;
        }
      }
    });
    S.save(data);
    confirmingId = null;
    renderList();
    renderDash();
    toast(hasMail
      ? '来院日時を確定しました（本番ではこの内容の確定メールが送られます）'
      : '来院日時を確定しました。メールの登録がないため、お電話でのご連絡をお願いします');
  }

  function setStatus(id, st) {
    data = S.load();
    data.bookings.forEach(function (b) {
      if (b.id === id) {
        b.status = st;
        if (st === 'cancelled') b.confirmedAt = null;
      }
    });
    S.save(data);
    confirmingId = null;
    renderList();
    renderDash();
    toast('キャンセルにしました');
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

  /* ----------------------- メール文面の編集 ----------------------- */
  var tplKey = 'ack';
  var tplDraft = null;   // 保存を押すまでの下書き

  // プレビュー用のサンプル（実際の申し込みがあればそれを使う）
  function sampleBooking() {
    if (data.bookings.length) return data.bookings[0];
    return {
      id: 'R0000SAMPLE', name: '山田　花子', kana: 'ヤマダ　ハナコ',
      tel: '090-1234-5678', email: 'hanako@example.com',
      date: S.ymd(S.addDays(S.today(), 3)), slot: null,
      time1: '10:00', time2: '10:30', anytime: false, confirmedAt: null,
      visitType: '初めて（初診）', menu: 'インプラントの相談',
      message: '右下の奥歯を失ってそのままにしています。'
    };
  }

  function stashTpl() {
    if (!tplDraft) return;
    tplDraft[tplKey].subject = $('tplSubject').value;
    tplDraft[tplKey].body = $('tplBody').value;
  }

  function renderTplTabs() {
    $('tplTabs').innerHTML = Object.keys(tplDraft).map(function (k) {
      return '<button type="button" data-k="' + k + '"' + (k === tplKey ? ' aria-selected="true"' : '') + '>'
        + escapeHtml(tplDraft[k].label) + '</button>';
    }).join('');
    Array.prototype.forEach.call($('tplTabs').querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        stashTpl();
        tplKey = b.dataset.k;
        renderTplTabs();
        loadTpl();
      });
    });
  }

  function loadTpl() {
    var t = tplDraft[tplKey];
    $('tplWhen').textContent = t.when;
    $('tplSubject').value = t.subject;
    $('tplBody').value = t.body;
    $('tplPreviewBox').classList.add('hide');
  }

  function renderTplTags() {
    $('tplTags').innerHTML = S.MAIL_TAGS.map(function (t) {
      return '<button type="button" class="tag-chip" data-t="' + escapeHtml(t) + '">' + escapeHtml(t) + '</button>';
    }).join('');
    Array.prototype.forEach.call($('tplTags').querySelectorAll('.tag-chip'), function (b) {
      b.addEventListener('click', function () {
        var ta = $('tplBody');
        var s = ta.selectionStart, e = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + b.dataset.t + ta.value.slice(e);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = s + b.dataset.t.length;
      });
    });
  }

  $('tplPreview').addEventListener('click', function () {
    stashTpl();
    var s = Object.assign({}, data.settings, {
      clinicName: $('sClinicName').value || data.settings.clinicName,
      clinicTel: $('sClinicTel').value || data.settings.clinicTel
    });
    var b = sampleBooking();
    var when = b.confirmedAt || (b.date + ' ' + (b.slot || b.time1 || '10:00'));
    $('tplPvSubject').textContent = '件名：' + S.fillTemplate(tplDraft[tplKey].subject, b, s, when);
    $('tplPvBody').textContent = S.fillTemplate(tplDraft[tplKey].body, b, s, when);
    $('tplPreviewBox').classList.remove('hide');
  });

  $('tplReset').addEventListener('click', function () {
    var def = S.DEFAULTS.settings.mailTemplates[tplKey];
    tplDraft[tplKey].subject = def.subject;
    tplDraft[tplKey].body = def.body;
    loadTpl();
    toast('この文面を初期状態に戻しました（保存するまで反映されません）');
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
    $('sClinicName').value = s.clinicName;
    $('sClinicTel').value = s.clinicTel;

    // 編集中の下書きがあれば残す（タブを行き来しても消えないように）
    if (!tplDraft) tplDraft = JSON.parse(JSON.stringify(s.mailTemplates));
    renderTplTabs();
    renderTplTags();
    loadTpl();
  }

  function saveSettings() {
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
    s.clinicName = $('sClinicName').value;
    s.clinicTel = $('sClinicTel').value;

    stashTpl();
    Object.keys(tplDraft).forEach(function (k) {
      s.mailTemplates[k].subject = tplDraft[k].subject;
      s.mailTemplates[k].body = tplDraft[k].body;
    });

    S.save(data);
    tplDraft = JSON.parse(JSON.stringify(s.mailTemplates));
    toast('保存しました。患者側の画面とメールの文面に反映されます');
  }

  function revertSettings() {
    tplDraft = null;   // 保存済みの内容に戻す
    fillSettings();
    toast('変更を取り消しました');
  }

  Array.prototype.forEach.call(document.querySelectorAll('.js-save'), function (b) {
    b.addEventListener('click', saveSettings);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.js-revert'), function (b) {
    b.addEventListener('click', revertSettings);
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
      { date: d1, slot: null, time1: '10:00', time2: '10:30', anytime: false, confirmedAt: null,
        mode: 'day', visitType: '初めて（初診）',
        name: '山田　花子', kana: 'ヤマダ　ハナコ', tel: '090-1234-5678', email: 'hanako@example.com',
        birth: '1978-04-12', menu: 'インプラントの相談',
        message: '右下の奥歯を失ってそのままにしています。費用もあわせて相談したいです。' },
      { date: d2, slot: '14:00', time1: null, time2: null, anytime: false, confirmedAt: null,
        mode: 'slot', visitType: '2回目以降（再診）',
        name: '鈴木　一郎', kana: 'スズキ　イチロウ', tel: '052-000-1111', email: 'ichiro@example.com',
        birth: '', menu: 'クリーニング・定期検診', message: '' },
      { date: d3, slot: null, time1: null, time2: null, anytime: true, confirmedAt: null,
        mode: 'day', visitType: '初めて（初診）',
        name: '佐藤　美咲', kana: 'サトウ　ミサキ', tel: '080-9876-5432', email: 'misaki@example.com',
        birth: '1991-11-03', menu: 'むし歯・歯の痛み',
        message: '昨日から右下の奥歯が痛みます。仕事の都合で、できれば午前中にお願いしたいです。' }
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
    confirmingId = null;
    tplDraft = null;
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
