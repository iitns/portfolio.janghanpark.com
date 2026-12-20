(function () {
  const TRACKS = ['민경채 5급', '민경채 7급', '국가직 7급 공채', '국가직 9급 공채', '연습문제'];
  const STUDY = '스터디 자료';
  const PRACTICE = '연습문제';
  const MINE = '내 답지';
  const TYPES = ['경험·상황', '개인발표', '개별역량', MINE, STUDY];
  const ALL = '';

  // 경험(과제 1) and 상황(과제 2) of the same set share one question paper and one answer sheet.
  const pairs = {};
  const pages = [];
  // 개별역량 questions are grouped into one page per category; old per-question ids still resolve.
  const CAT_SLUG = { 지원동기: 'motive', 공직관: 'view', '강점·역량': 'strength', 직무계획: 'plan', 조직적응: 'adapt', 경력검증: 'career', 마무리: 'closing' };
  const cats = {};
  const legacyId = {};
  window.QUESTIONS.forEach(q => {
    if (q.type === '개별역량') {
      let c = cats[q.category];
      if (!c) {
        const n = Object.keys(cats).length + 1;
        pages.push(c = cats[q.category] = {
          id: `${q.year}-cp-${CAT_SLUG[q.category] || n}`, year: q.year, track: q.track, tracks: [],
          type: '개별역량', set: String(n).padStart(2, '0'), category: q.category, items: []
        });
      }
      c.items.push(q);
      q.tracks.forEach(t => { if (!c.tracks.includes(t)) c.tracks.push(t); });
      legacyId[q.id] = c.id;
      return;
    }
    if (q.type !== '경험' && q.type !== '상황') return pages.push(q);
    const id = q.id.replace(/-(exp|sit)$/, '');
    if (!pairs[id]) pages.push(pairs[id] = { id, year: q.year, track: q.track, type: '경험·상황', set: q.set, original: q.original });
    pairs[id][q.type === '경험' ? 'exp' : 'sit'] = q;
  });

  // Pages spanning tracks sort after the per-track pages by number only; undated 2026 material goes last.
  const trackRank = q => q.tracks ? TRACKS.length : TRACKS.indexOf(q.track);
  const yearRank = q => q.year === 2026 ? 0 : q.year;
  const data = pages.sort((a, b) =>
    yearRank(b) - yearRank(a) ||
    trackRank(a) - trackRank(b) ||
    TYPES.indexOf(a.type) - TYPES.indexOf(b.type) ||
    a.set.localeCompare(b.set)
  );

  const $ = id => document.getElementById(id);
  const fYear = $('f-year'), fTrack = $('f-track'), fType = $('f-type');
  const stage = $('stage');
  const state = { year: ALL, track: ALL, type: ALL, idx: 0, list: data, show: false, peek: null, print: '' };

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function fillSelect(sel, label, values) {
    sel.innerHTML = `<option value="">${label}</option>` +
      values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  }
  fillSelect(fYear, '전체 연도', [...new Set(data.map(q => q.year))].sort((a, b) => b - a).map(y => y + '년'));
  const tracksOf = q => q.tracks || [q.track];
  fillSelect(fTrack, '전체 전형', TRACKS.filter(t => data.some(q => tracksOf(q).includes(t))));
  fillSelect(fType, '전체 유형', TYPES);
  [...fYear.options].slice(1).forEach(o => { o.value = parseInt(o.value, 10); });

  function applyFilters(keepId) {
    state.list = data.filter(q =>
      (!state.year || q.year === +state.year) &&
      (!state.track || tracksOf(q).includes(state.track)) &&
      (!state.type || q.type === state.type));
    const i = keepId ? state.list.findIndex(q => q.id === keepId) : -1;
    state.idx = i >= 0 ? i : 0;
  }

  // Ruled rows and row height / box width, measured from the official answer sheets.
  const SHEET = {
    '경험·상황': { rows: 12, ratio: 0.051 },
    개인발표: { rows: 21, ratio: 0.057 },
    개별역량: { rows: 12, ratio: 0.051 }
  };

  // ── Sheet markup ──
  function renderLines(text) {
    return text.split('\n').map(raw => {
      const line = raw.replace(/\s+$/, '');
      if (!line.trim()) return '<div class="ln"></div>';
      let cls = 'ln', body = line.trim();
      if (/^□/.test(body)) cls += ' h';
      else if (/^[ㅇ○]/.test(body)) { cls += ' b'; body = '○ ' + body.replace(/^[ㅇ○]\s*/, ''); }
      else if (/^-/.test(body)) { cls += ' s'; body = '- ' + body.replace(/^-\s*/, ''); }
      else if (/^\*/.test(body)) cls += ' n';
      let html = esc(body).replace(/^((?:○|-)\s)?(\([^)]{1,24}\))/, (m, p, k) => (p || '') + `<b class="k">${k}</b>`);
      return `<div class="${cls}">${html}</div>`;
    }).join('');
  }

  const examHeadLeft = q => q.track === PRACTICE
    ? '면접시험 대비<br>개인발표 연습문제'
    : q.track.startsWith('국가직')
    ? `${q.year}년도 국가공무원 ${q.track.slice(4, 6)}<br>공개경쟁채용 면접시험`
    : `${q.year}년도 민간경력 ${q.track.slice(-2)} 채용<br>경력경쟁채용 면접시험`;

  function examHeader(q, title) {
    const right = q.track === PRACTICE ? '' : q.original ? '원본 복원' : '수험생 복원';
    return `
      <div class="exam-head"><div>${examHeadLeft(q)}</div><div class="right">${right}</div></div>
      <div class="exam-title">${title}</div>
      <div class="exam-who"><span>${q.type === '개인발표' ? '성 명 :' : '면접조:'}</span><span>${q.type === '개인발표' ? '면접조 :' : '성명:'}</span></div>`;
  }

  function examExpSit(p) {
    const { exp, sit } = p;
    const note = (exp && exp.note) || (sit && sit.note);
    return `
      <div class="paper">
        ${examHeader(p, '경험 · 상황 면접 과제')}
        <span class="notice-tag">작성 시 주의사항</span>
        <ul class="notice">
          <li>경험 · 상황 면접을 준비하는 시간은 20분입니다. 주어진 시간 내에 작성을 완료해 주십시오.</li>
          <li>과제 순서에 따라 별도 제공되는 작성용지에 내용을 기술해 주십시오.</li>
          <li>면접 과제는 작성 완료 후 반드시 반납하여 주십시오.</li>
        </ul>
        ${exp ? `<div class="task">
          <div class="task-label"><b>과제 1</b><small>경험 면접</small></div>
          <div class="task-body">
            <div class="task-q">귀하가 ${esc(exp.prompt.replace(/^귀하가\s*/, ''))}</div>
            <ul class="task-bullets">${exp.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
          </div>
        </div>` : ''}
        ${sit ? `<div class="task">
          <div class="task-label"><b>과제 2</b><small>상황 면접</small></div>
          <div class="task-body">
            <div class="task-q">다음 상황에 처한다면 어떻게 행동할 것인지를 기술해 주십시오.</div>
            <p class="task-text">${esc(sit.body)}</p>
            ${sit.footnote ? `<div class="task-foot">${esc(sit.footnote)}</div>` : ''}
          </div>
        </div>` : ''}
        ${note ? `<div class="restored">※ ${esc(note)}</div>` : ''}
      </div>`;
  }

  function examPT(q) {
    const minutes = q.track === '국가직 7급 공채' || q.track === PRACTICE ? '8분' : '5분';
    const problem = q.problemText ||
      `다음의 제시자료를 참고하여 「${q.topic}」에 대해 (1) 현황과 문제점을 파악하고 (2) 바람직한 방안을 마련하여 보고하십시오.`;
    let html = `
      <div class="paper">
        ${examHeader(q, '개인발표 과제 질문지')}
        <span class="notice-tag">작성 시 주의사항</span>
        <ul class="notice">
          <li>다음 제시된 자료를 읽고 별도 제공되는 작성용지에 30분간 개인발표문을 작성하십시오.</li>
          <li>이를 면접위원 앞에서 ${minutes} 이내로 발표하십시오.</li>
          <li>발표가 끝나지 않았더라도 면접관이 끝내라고 하면 1분 안에 끝내고 면접관의 질의에 답변하십시오.</li>
          <li>제시 내용은 문제를 위해 재구성된 자료입니다. 실제 내용과 다르더라도 이 자료를 토대로 개인발표문을 작성하십시오.</li>
          <li>자료에 나와있지 않아도 본인이 합리적이라고 생각하는 가설을 세워서 활용해도 좋습니다.</li>
          <li>개인발표문 작성 시에 어떤 자료도 참고할 수 없습니다.</li>
        </ul>
        <div class="task">
          <div class="task-label"><b>문제</b></div>
          <div class="task-body">
            <div class="task-q">${esc(q.topic)}</div>
            <p class="task-text">${esc(problem)}</p>
            ${q.materials ? '' : '<div class="restored">※ 주제명만 복원되었습니다. 원 제시자료(현황·문제점·참고자료, 약 3쪽)는 공개되지 않았습니다.</div>'}
            ${q.reconstructed ? `<div class="restored">※ ${esc(typeof q.reconstructed === 'string' ? q.reconstructed : '수험생 후기를 바탕으로 재구성한 제시자료입니다. 수치·사례는 실제 문제지와 다를 수 있습니다.')}</div>` : ''}
          </div>
        </div>
        ${q.materials ? '<div class="pageno">(1/' + (q.materials.length + 1) + ')</div>' : ''}
      </div>`;
    (q.materials || []).forEach((m, i) => {
      html += `<div class="paper"><div class="mat-h">${esc(m.h)}</div>` +
        m.boxes.map(matBox).join('') +
        `<div class="pageno">(${i + 2}/${q.materials.length + 1})</div></div>`;
    });
    return html;
  }

  function matBox(b) {
    const badge = b.badge ? `<span class="chip gold">${esc(b.badge)}</span>` : '';
    const link = b.link ? `<p class="mat-link"><a href="#id=${esc(b.link)}">작성용지로 이동 ›</a></p>` : '';
    return `<div class="mat-box"><h4>${esc(b.title)}${badge}</h4>` +
      (b.paras || []).map(p => `<p>${esc(p)}</p>`).join('') +
      charts(b.charts) + tables(b.tables) + (b.after || []).map(p => `<p>${esc(p)}</p>`).join('') + charts(b.charts2) +
      link + '</div>';
  }

  function studyPage(p) {
    return p.sections.map((s, i) => `<div class="paper">` +
      (i ? '' : `<div class="exam-title">${esc(p.topic)}</div><div class="restored">※ ${esc(p.intro)}</div>`) +
      `<div class="mat-h">${esc(s.h)}</div>${s.boxes.map(matBox).join('')}</div>`).join('');
  }

  function cpPage(p) {
    const open = state.show || state.peek === p.id;
    const items = p.items.map((q, i) => {
      const intent = `<div class="card cp-card"><h3>질문 의도</h3><p class="speak">${esc(q.intent)}</p>` +
        (q.asked ? `<p class="cp-asked">기출: ${esc(q.asked)}</p>` : '') + '</div>';
      return `<div class="cp-item"><div class="cp-no">질문 ${i + 1} / ${p.items.length}</div>${intent}` +
        sheet(q, [open ? q.answer.sheet : ''], { who: '', ink: q.id }) + '</div>';
    }).join('');
    const reveal = open ? '' : '<button class="reveal" type="button" data-reveal>이 카테고리 예시답안 보기</button>';
    return reveal + items;
  }

  // Questions stay folded so the page doubles as a self-test; the answer toggle and print expand all.
  function minePage(p, openAll) {
    const all = p.groups.flatMap(g => g[1]);
    const done = all.filter(x => x.a).length;
    const stars = all.filter(x => x.star);
    let no = 0;
    const row = x => {
      no += 1;
      const body = x.a
        ? (x.key ? `<div class="my-key">${renderLines(x.key)}</div>` : '') +
          x.a.split('\n').filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')
        : '<p class="my-empty">아직 작성 전</p>';
      return `<details class="my-item${x.a ? ' done' : ''}"${openAll ? ' open' : ''}>
        <summary><span class="my-no">${no}</span><span class="my-q">${x.star ? '<b class="my-star">필수</b>' : ''}${esc(x.q)}</span></summary>
        <div class="my-a">${body}</div></details>`;
    };
    return `<div class="my-progress">작성 ${done} / ${all.length} · 필수 ${stars.filter(x => x.a).length} / ${stars.length}</div>` +
      p.groups.map(([cat, list]) => `<h3 class="my-cat">${esc(cat)}</h3>${list.map(row).join('')}`).join('');
  }

  function charts(list) {
    if (!list) return '';
    return '<div class="charts">' + list.map(c => {
      const max = Math.max(...c.bars.map(b => b[1]));
      const unit = c.unit || '%';
      const fmt = v => unit === '%' ? v.toFixed(1) + '%' : v.toLocaleString() + unit;
      return `<div class="chart"><h5>${esc(c.title)}</h5>` + c.bars.map(([k, v]) =>
        `<div class="bar"><span>${esc(k)}</span><span class="track"><span class="fill" style="width:${(v / max) * 100}%;display:block"></span></span><span class="v">${esc(fmt(v))}</span></div>`
      ).join('') + '</div>';
    }).join('') + '</div>';
  }

  function tables(list) {
    if (!list) return '';
    return list.map(t => `<table class="mat-table">${t.title ? `<caption>${esc(t.title)}</caption>` : ''}` +
      `<tr>${t.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>` +
      (t.plain || []).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') +
      t.rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('') +
      '</table>' + (t.note ? `<p class="mat-note">${esc(t.note)}</p>` : '')).join('');
  }

  // texts: [개인발표] or [과제 1, 과제 2]; an empty string leaves that box blank.
  function sheet(q, texts, opts) {
    const g = SHEET[q.type];
    const inkAttr = i => opts.ink && !opts.case ? ` data-ink="${esc(opts.ink + ':' + i)}"` : '';
    const box = (text, i = 0) => `<div class="rule-box"${text ? '' : inkAttr(i)} style="--rows:${g.rows};--ratio:${g.ratio}">
          <div class="sheet-body">${text ? renderLines(text) : ''}</div></div>`;
    const head = q.type === '개별역량'
      ? `<div class="es-bar">개별역량 면접 [예상질문]</div>
        <div class="cp-q"><span class="cp-cat">${esc(q.category)}</span>${esc(q.question)}</div>
        <div class="paper-cp">${box(texts[0])}</div>`
      : q.type === '개인발표'
      ? `<div class="pt-head"><div class="pt-title">개인발표내용(작성용지)</div>
          <table class="pt-who"><tr><td>성 명</td><td>${esc(opts.who)}</td></tr><tr><td>면접조</td><td></td></tr></table></div>${box(texts[0])}`
      : `<div class="es-bar">경험·상황 면접과제 [작성용지]</div>
        <div class="es-who"><span>조 번호 :</span><span>성명 : ${esc(opts.who)}</span></div>
        ${texts.map((t, i) => `<div class="es-task"><span class="es-no">${i + 1}.</span>${box(t, i)}</div>`).join('')}`;
    return `
      <div class="paper ${opts.case ? 'case' : ''}">
        ${head}
        ${(opts.memos || []).map(m => `<div class="memo">${esc(m)}</div>`).join('')}
      </div>`;
  }

  function qaList(items) {
    return '<ul class="qa">' + items.map(([q, a, real]) =>
      `<li><div class="q">${real ? '<span class="real">기출</span>' : ''}${esc(q)}</div><div class="a">${esc(a)}</div></li>`).join('') + '</ul>';
  }

  const single = p => p.type !== '경험·상황';
  const parts = p => single(p) ? [[p, '']] : [[p.exp, '과제 1 · '], [p.sit, '과제 2 · ']].filter(x => x[0]);
  const isModel = q => !!q && q.answer.kind === 'model';
  const hasExample = p => parts(p).some(([q]) => isModel(q) || (q.cases && q.cases.length));
  const blanks = p => single(p) ? [''] : ['', ''];

  function templateBlock(p) {
    return `<div class="section-label"><span class="chip gray">작성 틀</span>답안 구성</div>` +
      sheet(p, blanks(p), { who: '', ink: p.id }) +
      (hasExample(p)
        ? `<button class="reveal" type="button" data-reveal>이 문제 예시답안 보기</button>`
        : `<button class="reveal" type="button" disabled>예시답안 준비 중</button>`);
  }

  const answerTexts = p => single(p) ? [isModel(p) ? p.answer.sheet : ''] : [p.exp, p.sit].map(q => isModel(q) ? q.answer.sheet : '');

  function answerBlock(p) {
    if (!state.show && state.peek !== p.id) return templateBlock(p);
    const ps = parts(p);
    const texts = answerTexts(p);
    const missing = ps.filter(([q]) => !isModel(q)).map(([q, pre]) => pre + (q.answer.kind === 'pending' ? '작성 예정' : '미작성'));
    let html;
    if (ps.some(([q]) => isModel(q))) {
      html = `<div class="section-label"><span class="chip">예시답안</span>작성용지${missing.length ? ' · ' + missing.join(', ') : ''}</div>`;
    } else {
      html = `<div class="section-label"><span class="chip gray">${missing.join(', ')}</span>예시답안 없음</div>`;
    }
    html += sheet(p, texts, { who: texts.some(Boolean) ? '예시답안' : '', ink: p.id });
    ps.forEach(([q, pre]) => {
      const a = q.answer;
      if (a.kind === 'pending' && a.points && a.points.length) html += `<div class="card"><h3>${pre}작성 포인트</h3><ul class="points">${a.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
      if (a.speak) html += `<div class="card"><h3>${pre}말로 설명할 때 (약 1분)</h3><p class="speak">${esc(a.speak)}</p></div>`;
      if (a.followups && a.followups.length) html += `<div class="card"><h3>${pre}예상 후속질문</h3>${a.followups.some(f => f[2]) ? `<p class="legend"><span class="real">기출</span> ${q.year} 면접 후기에서 실제로 나온 질문</p>` : ''}${qaList(a.followups)}</div>`;
      if (a.more && a.more.length) html += `<div class="card"><h3>${pre}추가 예상질문</h3><p class="legend">${esc(a.moreNote || '')}</p>${qaList(a.more)}</div>`;
    });
    caseGroups(p).forEach(g => {
      html += `<div class="section-label"><span class="chip gold">합격자 사례</span>${esc(g.label)}</div>`;
      html += sheet(p, g.texts, { who: '합격자', case: true, memos: g.memos });
      g.qa.forEach(([pre, qa]) => { html += `<div class="card"><h3>${pre}실제 면접 질의응답</h3>${qaList(qa)}</div>`; });
    });
    return html;
  }

  // One candidate's cases for 과제 1 and 과제 2 share a label and go on one sheet.
  function caseGroups(p) {
    const groups = [];
    for (const [q, pre] of parts(p)) {
      (q.cases || []).forEach(c => {
        let g = groups.find(x => x.label === c.label);
        if (!g) groups.push(g = { label: c.label, texts: blanks(p), memos: [], qa: [] });
        g.texts[single(p) ? 0 : q.type === '경험' ? 0 : 1] = c.sheet;
        if (c.memo) g.memos.push(c.memo);
        if (c.qa && c.qa.length) g.qa.push([pre, c.qa]);
      });
    }
    return groups;
  }

  // ── Handwriting: pen and mouse draw on blank boxes, fingers keep scrolling and swiping ──
  // Points are stored as [x, y, pressure] normalized by box width, so ink survives resizes.
  const INK = '#13306b';
  const ink = { tool: 'pen', penAt: 0, boxes: [], history: [], ro: null };
  const inkLoad = k => { try { return JSON.parse(localStorage.getItem('ink:' + k)) || []; } catch (e) { return []; } };
  const inkSave = (k, s) => {
    try { s.length ? localStorage.setItem('ink:' + k, JSON.stringify(s)) : localStorage.removeItem('ink:' + k); } catch (e) {}
  };

  function mountInk() {
    if (ink.ro) ink.ro.disconnect();
    ink.ro = window.ResizeObserver ? new ResizeObserver(es => es.forEach(e => e.target._ink.redraw())) : null;
    ink.boxes = [];
    ink.history = [];
    stage.querySelectorAll('.rule-box[data-ink]').forEach(box => {
      const cv = document.createElement('canvas');
      cv.className = 'ink';
      box.appendChild(cv);
      const ctx = cv.getContext('2d');
      const c = { key: box.dataset.ink, strokes: inkLoad(box.dataset.ink) };
      let cur = null, w = 1;
      const seg = (s, i) => {
        ctx.lineWidth = w * 0.003 * (0.5 + s[i + 2]);
        ctx.beginPath();
        ctx.moveTo(s[i - 3] * w, s[i - 2] * w);
        ctx.lineTo(s[i] * w, s[i + 1] * w);
        ctx.stroke();
      };
      c.redraw = () => {
        const r = box.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        w = r.width || 1;
        cv.width = Math.round(r.width * dpr);
        cv.height = Math.round(r.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.strokeStyle = INK;
        c.strokes.forEach(s => { for (let i = 3; i < s.length; i += 3) seg(s, i); });
      };
      c.save = () => inkSave(c.key, c.strokes);
      const pos = e => {
        const r = cv.getBoundingClientRect();
        return [+((e.clientX - r.left) / w).toFixed(4), +((e.clientY - r.top) / w).toFixed(4),
          e.pointerType === 'pen' ? +(e.pressure || 0.5).toFixed(2) : 0.5];
      };
      const erase = e => {
        const [x, y] = pos(e);
        const i = c.strokes.findIndex(s => {
          for (let j = 0; j < s.length; j += 3) if (Math.hypot(s[j] - x, s[j + 1] - y) < 0.015) return true;
          return false;
        });
        if (i < 0) return;
        ink.history.push({ c, stroke: c.strokes[i], at: i });
        c.strokes.splice(i, 1);
        c.redraw();
      };
      // Safari would otherwise scroll the page under the Pencil.
      const stopStylus = e => { if ([...e.touches].some(t => t.touchType === 'stylus')) e.preventDefault(); };
      cv.addEventListener('touchstart', stopStylus, { passive: false });
      cv.addEventListener('touchmove', stopStylus, { passive: false });
      cv.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch' || e.button > 0) return;
        e.preventDefault();
        ink.penAt = Date.now();
        cv.setPointerCapture(e.pointerId);
        if (ink.tool === 'erase') { cur = 'erase'; erase(e); return; }
        const p = pos(e);
        cur = [...p, ...p];
        c.strokes.push(cur);
        seg(cur, 3);
      });
      cv.addEventListener('pointermove', e => {
        if (!cur || e.pointerType === 'touch') return;
        ink.penAt = Date.now();
        if (cur === 'erase') return erase(e);
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        (evs.length ? evs : [e]).forEach(ev => { cur.push(...pos(ev)); seg(cur, cur.length - 3); });
      });
      const end = () => {
        if (!cur) return;
        if (cur !== 'erase') ink.history.push({ c, stroke: cur });
        c.save();
        cur = null;
      };
      cv.addEventListener('pointerup', end);
      cv.addEventListener('pointercancel', end);
      box._ink = c;
      ink.boxes.push(c);
      c.redraw();
      if (ink.ro) ink.ro.observe(box);
    });
    $('ink-tools').hidden = !ink.boxes.length;
  }

  function setTool(t) {
    ink.tool = t;
    document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    stage.classList.toggle('erasing', t === 'erase');
  }
  document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('ink-undo').addEventListener('click', () => {
    const h = ink.history.pop();
    if (!h) return;
    if (h.cleared) h.c.strokes = h.cleared;
    else if (h.at !== undefined) h.c.strokes.splice(h.at, 0, h.stroke);
    else h.c.strokes.splice(h.c.strokes.indexOf(h.stroke), 1);
    h.c.save();
    h.c.redraw();
  });
  $('ink-clear').addEventListener('click', () => {
    const used = ink.boxes.filter(c => c.strokes.length);
    if (!used.length || !confirm('이 페이지에 쓴 손글씨를 모두 지울까요?')) return;
    used.forEach(c => { ink.history.push({ c, cleared: c.strokes }); c.strokes = []; c.save(); c.redraw(); });
  });

  // ── Print view: each question paper and answer sheet fills its own A4 page ──
  function printDoc(p) {
    if (p.type === STUDY) return studyPage(p);
    if (p.type === MINE) return minePage(p, true);
    if (p.type === '개별역량') {
      return p.items.map(q => sheet(q, [state.show ? q.answer.sheet : ''], { who: '', ink: q.id })).join('');
    }
    const texts = state.show ? answerTexts(p) : blanks(p);
    return (p.type === '개인발표' ? examPT(p) : examExpSit(p)) +
      sheet(p, texts, { who: texts.some(Boolean) ? '예시답안' : '', ink: p.id });
  }

  function renderPrint() {
    const list = state.print === 'all' ? state.list : state.list.slice(state.idx, state.idx + 1);
    $('print-scope').value = state.print;
    $('print-scope').options[1].textContent = `목록 전체 (${state.list.length}문제)`;
    $('print-answer').checked = state.show;
    stage.classList.remove('slide-next', 'slide-prev');
    stage.innerHTML = list.length ? list.map(printDoc).join('') : '<div class="empty">선택한 조건에 해당하는 문제가 없습니다.</div>';
    mountInk();
    window.scrollTo({ top: 0 });
    writeHash();
  }

  function render(dir) {
    document.body.classList.toggle('print-view', !!state.print);
    if (state.print) return renderPrint();
    const n = state.list.length;
    const q = state.list[state.idx];
    $('counter').textContent = $('counter-m').textContent = n ? `${state.idx + 1} / ${n}` : '0 / 0';
    ['prev', 'prev-m'].forEach(id => $(id).disabled = state.idx <= 0);
    ['next', 'next-m'].forEach(id => $(id).disabled = state.idx >= n - 1);
    if (!q) {
      stage.innerHTML = '<div class="empty">선택한 조건에 해당하는 문제가 없습니다.</div>';
      mountInk();
      writeHash();
      return;
    }
    const kind = q.type === '경험·상황' ? '경험·상황 과제' : q.type;
    const chip = q.tracks ? q.tracks.map(t => t.slice(-2)).join('·').replace(/^/, '민경채 ') : q.track;
    const tail = q.type === '경험·상황' ? ' · ' + q.set + '세트' : q.type === '개별역량' ? ' · ' + q.category + ' (' + q.items.length + '문항)' : '';
    const study = q.type === STUDY;
    const mark = q.type === '개인발표' && q.materials ? '<span class="chip teal">제시자료 포함</span>' : '';
    stage.innerHTML =
      `<div class="section-label"><span class="chip">${esc(chip)}</span>${study || q.type === MINE ? '' : q.year + '년 · '}${kind}${tail}${mark}</div>` +
      (study ? studyPage(q) : q.type === MINE ? minePage(q, state.show) : q.type === '개별역량' ? cpPage(q) : (q.type === '개인발표' ? examPT(q) : examExpSit(q)) + answerBlock(q));
    stage.classList.remove('slide-next', 'slide-prev');
    if (dir) { void stage.offsetWidth; stage.classList.add(dir > 0 ? 'slide-next' : 'slide-prev'); }
    mountInk();
    window.scrollTo({ top: 0 });
    writeHash();
  }

  function go(d) {
    const j = state.idx + d;
    if (j < 0 || j >= state.list.length || state.print === 'all') return;
    state.idx = j;
    state.peek = null;
    render(d);
  }

  function pageTitle() {
    const q = state.list[state.idx];
    if (state.print === 'all') return `[민경채 면접] - 목록 전체 (${state.list.length}문제)`;
    if (!q) return '민경채 면접 기출';
    const topic = q.topic ? q.topic
      : q.type === '개별역량' ? q.category
      : `${q.year} ${q.track} ${q.set}세트`;
    return `[민경채 면접] - (${q.type}) ${topic}`;
  }

  function writeHash() {
    document.title = pageTitle();
    const p = new URLSearchParams();
    if (state.year) p.set('y', state.year);
    if (state.track) p.set('t', state.track);
    if (state.type) p.set('k', state.type);
    const q = state.list[state.idx];
    if (q) p.set('id', q.id);
    if (state.print) p.set('print', state.print);
    history.replaceState(null, '', '#' + p.toString());
  }

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    state.year = p.get('y') || ALL;
    state.track = p.get('t') || ALL;
    state.type = p.get('k') || ALL;
    if (state.type === '경험' || state.type === '상황') state.type = '경험·상황';
    state.print = ['one', 'all'].includes(p.get('print')) ? p.get('print') : '';
    fYear.value = state.year; fTrack.value = state.track; fType.value = state.type;
    const want = (p.get('id') || '').replace(/-(exp|sit)$/, '');
    applyFilters(legacyId[want] || want);
  }

  function onFilter() {
    const cur = state.list[state.idx];
    state.year = fYear.value; state.track = fTrack.value; state.type = fType.value;
    applyFilters(cur && cur.id);
    render(0);
  }
  [fYear, fTrack, fType].forEach(s => s.addEventListener('change', onFilter));

  ['prev', 'prev-m'].forEach(id => $(id).addEventListener('click', () => go(-1)));
  ['next', 'next-m'].forEach(id => $(id).addEventListener('click', () => go(1)));
  document.addEventListener('keydown', e => {
    if (e.target.closest('select')) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });

  let sx = 0, sy = 0, tracking = false;
  stage.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.touches[0].touchType === 'stylus') return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
  }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    if (Date.now() - ink.penAt < 800) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  }, { passive: true });

  const toggle = $('toggle-answer');
  function setShow(v) {
    state.show = v;
    state.peek = null;
    toggle.setAttribute('aria-pressed', String(v));
    try { localStorage.setItem('showAnswer', v ? '1' : '0'); } catch (e) {}
  }
  toggle.addEventListener('click', () => { setShow(!state.show); render(0); });
  stage.addEventListener('click', e => {
    if (!e.target.closest('[data-reveal]')) return;
    state.peek = state.list[state.idx].id;
    render(0);
  });
  try { state.show = localStorage.getItem('showAnswer') === '1'; } catch (e) {}

  $('brand').addEventListener('click', e => {
    e.preventDefault();
    fYear.value = fTrack.value = fType.value = '';
    state.year = state.track = state.type = ALL;
    state.peek = null;
    applyFilters();
    render(0);
  });

  const setPrint = v => { state.print = v; state.peek = null; render(0); };
  $('print-open').addEventListener('click', () => setPrint('one'));
  $('print-exit').addEventListener('click', () => setPrint(''));
  $('print-scope').addEventListener('change', e => setPrint(e.target.value));
  $('print-answer').addEventListener('change', e => { setShow(e.target.checked); render(0); });
  // Chrome on iPad can ignore window.print(), and it reports itself as a Mac, so check for touch too.
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('print-go').addEventListener('click', () => {
    $('print-hint').hidden = !isIOS;
    window.print();
  });
  // Cmd/Ctrl+P from the normal view prints the current question in the print layout.
  let autoPrint = false;
  window.addEventListener('beforeprint', () => { if (!state.print) { autoPrint = true; setPrint('one'); } });
  window.addEventListener('afterprint', () => { if (autoPrint) { autoPrint = false; setPrint(''); } });

  window.addEventListener('hashchange', () => { readHash(); render(0); });

  readHash();
  setShow(state.show);
  render(0);
})();
