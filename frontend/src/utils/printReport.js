const skillLabels = {
    main_idea: 'Ana fikir',
    key_detail: 'Önemli bilgi',
    cause_effect: 'Neden-sonuç',
    inference: 'Çıkarım',
    character_event_relationship: 'Karakter / olay',
    context_meaning: 'Bağlamdan anlam',
    general_evaluation: 'Genel değerlendirme',
};

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatDate = (isoDate) => {
    if (!isoDate) return '—';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const classifyLevel = (accuracy) => {
    if (accuracy >= 96) return { label: 'Bağımsız Düzey', color: '#15803D', bg: '#DCFCE7', border: '#86EFAC' };
    if (accuracy >= 90) return { label: 'Öğretimsel Düzey', color: '#B45309', bg: '#FEF3C7', border: '#FCD34D' };
    return { label: 'Destek Gerektirir', color: '#B91C1C', bg: '#FEE2E2', border: '#FCA5A5' };
};

const resolveTextTitle = (analysis, texts = []) => {
    const matched = texts.find(
        (t) => (analysis.readingTextId != null && String(t.id) === String(analysis.readingTextId))
            || String(t.id) === String(analysis.textKey),
    );
    if (matched) return matched.title;
    const snippet = (analysis.referenceText || '').split(/\s+/).slice(0, 4).join(' ');
    return snippet ? `${snippet}…` : 'Okuma metni';
};

const buildChartSvg = (analyses) => {
    const recent = [...analyses].slice(0, 8).reverse();
    if (recent.length === 0) return '';
    const speeds = recent.map((item) => Math.round(item.correctWordsPerMinute ?? 0));
    const maxVal = Math.max(100, ...speeds);
    const toY = (val) => Math.round(130 - ((val / maxVal) * 98));
    const points = speeds.map((speed, index) => {
        const x = speeds.length === 1 ? 260 : Math.round(34 + (index * (452 / (speeds.length - 1))));
        return { x, y: toY(speed), speed };
    });
    const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
    const areaPoints = points.length > 1
        ? `${points[0].x},134 ${polyline} ${points[points.length - 1].x},134`
        : '';
    const targetY = toY(95);

    const circles = points.map((p, idx) => `
    <circle cx="${p.x}" cy="${p.y}" r="${idx === points.length - 1 ? 5 : 4}" fill="#3B36D9" stroke="#fff" stroke-width="1.5" />
    <text x="${p.x}" y="${Math.max(14, p.y - 10)}" text-anchor="middle" font-size="11" fill="#131F45" font-weight="700">${p.speed}</text>
  `).join('');

    return `
    <svg viewBox="0 0 520 150" width="100%" style="max-height:155px;display:block;">
      <line x1="20" y1="134" x2="500" y2="134" stroke="#E2E8F0" stroke-width="1" />
      <line x1="20" y1="${targetY}" x2="500" y2="${targetY}" stroke="#94A3B8" stroke-dasharray="4 4" />
      <text x="24" y="${Math.max(12, targetY - 5)}" font-size="10" fill="#64748B">Hedef: 95 kel/dk</text>
      ${areaPoints ? `<polygon points="${areaPoints}" fill="#3B36D9" fill-opacity="0.07" />` : ''}
      ${points.length > 1 ? `<polyline points="${polyline}" fill="none" stroke="#3B36D9" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${circles}
    </svg>
  `;
};

const aggregateSkills = (attempts) => {
    const totals = new Map();
    for (const attempt of attempts) {
        for (const item of attempt.skills ?? []) {
            const current = totals.get(item.skill) ?? { score: 0, max: 0 };
            current.score += Number(item.score ?? 0);
            current.max += Number(item.maximum ?? 1);
            totals.set(item.skill, current);
        }
    }
    return Array.from(totals.entries()).map(([skill, data]) => ({
        label: skillLabels[skill] ?? skill,
        percent: data.max > 0 ? Math.round((data.score / data.max) * 100) : 0,
        score: data.score,
        max: data.max,
    }));
};

export function printStudentReport({
    student,
    analyses = [],
    comprehensionAttempts = [],
    texts = [],
}) {
    const reportWindow = window.open('', '_blank', 'width=940,height=800');
    if (!reportWindow) {
        window.alert('Karne penceresi tarayıcı tarafından engellendi. Açılır pencere (popup) izni verip tekrar deneyin.');
        return;
    }

    const latest = analyses[0] ?? null;
    const latestAccuracy = latest ? Math.round(latest.accuracyPercent ?? 0) : 0;
    const latestSpeed = latest ? Math.round(latest.correctWordsPerMinute ?? 0) : 0;
    const avgAccuracy = analyses.length
        ? Math.round(analyses.reduce((sum, a) => sum + (a.accuracyPercent ?? 0), 0) / analyses.length)
        : 0;
    const avgSpeed = analyses.length
        ? Math.round(analyses.reduce((sum, a) => sum + (a.correctWordsPerMinute ?? 0), 0) / analyses.length)
        : 0;
    const latestTest = comprehensionAttempts[0] ?? null;
    const level = latest
        ? classifyLevel(latestAccuracy)
        : { label: 'Henüz Değerlendirilmedi', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' };
    const skillSummary = aggregateSkills(comprehensionAttempts);
    const generatedAt = new Date().toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

    const readingRows = analyses.slice(0, 8).map((item) => `
    <tr>
      <td><strong>${escapeHtml(resolveTextTitle(item, texts))}</strong></td>
      <td>${escapeHtml(formatDate(item.createdAt))}</td>
      <td><strong>%${Math.round(item.accuracyPercent ?? 0)}</strong></td>
      <td>${Math.round(item.correctWordsPerMinute ?? 0)} kel/dk</td>
      <td>${item.correctCount ?? 0}</td>
      <td>${(item.errorCount ?? 0) + (item.missingCount ?? 0)}</td>
    </tr>
  `).join('');

    const testRows = comprehensionAttempts.slice(0, 6).map((attempt) => {
        const badges = (attempt.skills ?? []).map((s) => {
            const label = skillLabels[s.skill] ?? s.skill;
            const ok = Number(s.score) >= (s.maximum || 1);
            return `<span class="badge ${ok ? 'ok' : 'err'}">${escapeHtml(label)} ${ok ? '✓' : '✗'}</span>`;
        }).join('');
        return `
      <tr>
        <td><strong>${escapeHtml(attempt.textTitle || 'Okuma metni')}</strong></td>
        <td>${escapeHtml(formatDate(attempt.submittedAt || attempt.createdAt))}</td>
        <td><strong>${Number(attempt.totalScore ?? 0).toLocaleString('tr-TR')} / ${attempt.maxScore ?? 7}</strong></td>
        <td><div class="badges">${badges || '—'}</div></td>
      </tr>
    `;
    }).join('');

    const skillBars = skillSummary.map((item) => {
        const barColor = item.percent >= 75 ? '#16A34A' : item.percent >= 50 ? '#D97706' : '#DC2626';
        return `
      <div class="skill-row">
        <div class="skill-head">
          <span>${escapeHtml(item.label)}</span>
          <strong>%${item.percent} (${Number(item.score).toLocaleString('tr-TR')}/${item.max})</strong>
        </div>
        <div class="bar"><i style="width:${item.percent}%;background:${barColor};"></i></div>
      </div>
    `;
    }).join('');

    const studentMeta = [
        student?.className ? `Sınıf: ${escapeHtml(student.className)}` : null,
        student?.age ? `Yaş: ${escapeHtml(student.age)}` : null,
        `Tarih: ${escapeHtml(generatedAt)}`,
    ].filter(Boolean).join('  ·  ');

    const html = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>YAZTEK Gelişim Karnesi</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #F1F5F9; color: #131F45; font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.45; }
    .toolbar { max-width: 210mm; margin: 14px auto 0; padding: 0 4px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .toolbar small { color: #64748B; font-size: 12px; }
    .toolbar-actions { display: flex; gap: 8px; }
    .toolbar button { border: 1px solid #3B36D9; background: #3B36D9; color: #fff; padding: 8px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px; }
    .toolbar button.sec { border-color: #CBD5E1; background: #fff; color: #131F45; }

    .paper { max-width: 210mm; min-height: 297mm; margin: 12px auto 24px; background: #fff; box-shadow: 0 10px 30px rgba(15, 23, 42, .08); border-radius: 8px; overflow: hidden; }
    .accent-bar { height: 6px; background: linear-gradient(90deg, #131F45 0%, #3B36D9 100%); }

    table.print-layout { width: 100%; border-collapse: collapse; }
    table.print-layout > thead td { height: 12mm; }
    table.print-layout > tfoot td { height: 12mm; }
    .content-cell { padding: 0 16mm; }

    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1.5px solid #E2E8F0; padding-bottom: 14px; margin-bottom: 16px; }
    .brand { font-size: 28px; font-weight: 800; letter-spacing: -0.6px; line-height: 1; }
    .brand span { color: #3B36D9; }
    .doc-label { display: inline-block; margin-top: 6px; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5A6788; }
    .student-box { text-align: right; }
    .student-box h1 { font-size: 21px; margin: 0 0 4px; color: #0F172A; }
    .sub { color: #5A6788; font-size: 11.5px; }
    .level-pill { display: inline-block; margin-top: 7px; padding: 4px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 700; color: ${level.color}; background: ${level.bg}; border: 1px solid ${level.border}; }

    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; break-inside: avoid; }
    .kpi { border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #F8FAFC; }
    .kpi small { display: block; font-size: 10px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: .04em; }
    .kpi strong { display: block; font-size: 22px; margin: 2px 0; color: #0F172A; }
    .kpi span { font-size: 11px; color: #64748B; }

    .note { border-left: 4px solid #3B36D9; background: #EEF2FF; border-radius: 0 10px 10px 0; padding: 10px 14px; font-size: 12.5px; margin: 12px 0 16px; break-inside: avoid; }
    .section { margin-top: 16px; break-inside: avoid; }
    .section-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #3B36D9; margin: 0 0 8px; padding-bottom: 4px; border-bottom: 1px solid #E2E8F0; }

    .chart-box { border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #FCFDFF; }

    table.data { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    table.data th, table.data td { border-bottom: 1px solid #E2E8F0; padding: 7px 8px; text-align: left; vertical-align: top; }
    table.data th { background: #F8FAFC; color: #475569; font-weight: 700; font-size: 11px; }
    table.data tr { break-inside: avoid; }

    .badges { display: flex; flex-wrap: wrap; gap: 4px; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 5px; font-size: 10px; font-weight: 600; }
    .badge.ok { background: #DCFCE7; color: #166534; }
    .badge.err { background: #FEE2E2; color: #991B1B; }

    .skills-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 18px; }
    .skill-head { display: flex; justify-content: space-between; font-size: 11.5px; margin-bottom: 3px; }
    .bar { height: 7px; border-radius: 99px; background: #E2E8F0; overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: 99px; }

    .footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #E2E8F0; font-size: 10.5px; color: #64748B; display: flex; justify-content: space-between; gap: 12px; break-inside: avoid; }

    @media print {
      html, body { background: #fff; }
      .toolbar { display: none !important; }
      .paper { max-width: none; min-height: auto; margin: 0; box-shadow: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <small>İpucu: PDF kaydederken kenar boşluğu veya üstbilgi/altbilgi görünmez.</small>
    <div class="toolbar-actions">
      <button type="button" onclick="window.print()">PDF Olarak Kaydet / Yazdır</button>
      <button type="button" class="sec" onclick="window.close()">Kapat</button>
    </div>
  </div>

  <div class="paper">
    <div class="accent-bar"></div>
    <table class="print-layout">
      <thead><tr><td></td></tr></thead>
      <tbody>
        <tr>
          <td class="content-cell">
            <div class="header">
              <div>
                <div class="brand">YAZ<span>TEK</span></div>
                <div class="doc-label">Okuma Akıcılığı ve Anlama Gelişim Karnesi</div>
              </div>
              <div class="student-box">
                <h1>${escapeHtml(student?.name || 'Öğrenci')}</h1>
                <div class="sub">${studentMeta}</div>
                <div><span class="level-pill">${escapeHtml(level.label)}</span></div>
              </div>
            </div>

            <div class="grid">
              <div class="kpi">
                <small>Son Doğruluk</small>
                <strong>${latest ? `%${latestAccuracy}` : '—'}</strong>
                <span>Ortalama: %${avgAccuracy}</span>
              </div>
              <div class="kpi">
                <small>Son Okuma Hızı</small>
                <strong>${latest ? latestSpeed : '—'}</strong>
                <span>Ortalama: ${avgSpeed} kel/dk</span>
              </div>
              <div class="kpi">
                <small>Son Anlama Testi</small>
                <strong>${latestTest ? `${Number(latestTest.totalScore ?? 0).toLocaleString('tr-TR')} / ${latestTest.maxScore ?? 7}` : '—'}</strong>
                <span>Toplam ${comprehensionAttempts.length} test</span>
              </div>
              <div class="kpi">
                <small>Okuma Oturumu</small>
                <strong>${analyses.length}</strong>
                <span>Akyol (2011) ölçütü</span>
              </div>
            </div>

            ${student?.note && student.note !== 'Henüz değerlendirme yapılmadı.' ? `
              <div class="note"><strong>Mentör Değerlendirmesi:</strong> ${escapeHtml(student.note)}</div>
            ` : ''}

            ${analyses.length > 0 ? `
              <div class="section">
                <div class="section-title">Okuma Hızı Gelişim Grafiği (Son ${Math.min(8, analyses.length)} Okuma)</div>
                <div class="chart-box">${buildChartSvg(analyses)}</div>
              </div>
            ` : ''}

            <div class="section">
              <div class="section-title">Okuma Geçmişi</div>
              ${analyses.length === 0 ? '<p class="sub">Henüz tamamlanmış okuma kaydı bulunmuyor.</p>' : `
                <table class="data">
                  <thead>
                    <tr><th>Metin</th><th>Tarih</th><th>Doğruluk</th><th>Hız</th><th>Doğru</th><th>Hata/Eksik</th></tr>
                  </thead>
                  <tbody>${readingRows}</tbody>
                </table>
              `}
            </div>

            ${skillSummary.length > 0 ? `
              <div class="section">
                <div class="section-title">Beceri Bazlı Anlama Başarısı</div>
                <div class="skills-grid">${skillBars}</div>
              </div>
            ` : ''}

            ${comprehensionAttempts.length > 0 ? `
              <div class="section">
                <div class="section-title">Son Anlama Testleri</div>
                <table class="data">
                  <thead>
                    <tr><th>Metin</th><th>Tarih</th><th>Puan</th><th>Beceri Dağılımı</th></tr>
                  </thead>
                  <tbody>${testRows}</tbody>
                </table>
              </div>
            ` : ''}

            <div class="footer">
              <span>Akyol (2011) Düzey Eşikleri: %96–100 Bağımsız · %90–95 Öğretimsel · %90 altı Destek</span>
              <span>YAZTEK · ${escapeHtml(generatedAt)}</span>
            </div>
          </td>
        </tr>
      </tbody>
      <tfoot><tr><td></td></tr></tfoot>
    </table>
  </div>
</body>
</html>`;

    reportWindow.document.open();
    reportWindow.document.write(html);
    reportWindow.document.close();
    reportWindow.focus();
    setTimeout(() => {
        try { reportWindow.print(); } catch { }
    }, 300);
}