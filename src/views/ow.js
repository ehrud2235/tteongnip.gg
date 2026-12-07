// 오버워치 화면: 랭킹, 최근 내전, 내전 상세, 개인 페이지, 영웅 통계
import { html } from '../util/html.js';
import { fmtAvg, fmtDuration, fmtNum, fmtPct } from '../util/format.js';
import { relationList, splitRelations } from '../stats.js';
import { FORMAT_NAMES, matchHighlights, owFormat, ROLE_NAMES } from '../overwatch.js';
import { owMatchPir } from '../pir.js';
import { owPlayerBlurb } from '../quips.js';
import { layout } from './pages.js';
import {
  delta,
  emptyState,
  fmtPlayTime,
  groupedByDay,
  heroIcon,
  isDraw,
  sortRows,
  sortTh,
  mvpBadge,
  owPirExplainer,
  pirCell,
  owMatchUrl,
  owPlayerName,
  owPlayerUrl,
  ratingChart,
  resultDots,
  roleBadge,
  streakBadge,
  titleBadges,
  winRateCell,
  blurbBox,
} from './components.js';

const page = (ctx, opts) => layout(ctx, { ...opts, game: 'ow' });

const tabQuery = (ctx, extra = '') => {
  const q = [ctx.owTab !== 'all' ? `f=${ctx.owTab}` : '', extra].filter(Boolean).join('&');
  return q ? `?${q}` : '';
};

/** 전체 / 5대5 / 6대6 탭. 탭마다 그 판들로만 따로 계산한다. */
function formatTabs(ctx, basePath) {
  return html`<nav class="tabs" aria-label="인원">${['all', '5v5', '6v6'].map((key) => {
    const count = ctx.data.ow[key].matches.length;
    return html`<a href="${basePath}${key === 'all' ? '' : `?f=${key}`}" ${ctx.owTab === key ? html`aria-current="page"` : ''}>${FORMAT_NAMES[key]} <small>${count}</small></a>`;
  })}</nav>`;
}

/** 한 판에서 한 영웅 전부: 가장 오래 한 영웅이 크게, 나머지도 얼굴과 플레이 시간까지 */
function heroesCell(ctx, p) {
  if (p.heroes.length <= 1) {
    return html`<div class="hero-cell">${heroIcon(ctx.owh, p.hero, 32, { fallback: 'none' })}<span class="hero-main">${p.hero}</span></div>`;
  }
  return html`<div class="hero-list">${p.heroes.map(
    (h, i) => html`<span class="hero-item ${i === 0 ? 'main' : ''}" title="${h.hero} ${fmtPlayTime(h.seconds)}">${heroIcon(ctx.owh, h.hero, i === 0 ? 32 : 24, { fallback: 'none' })}<span><b>${h.hero}</b><small>${fmtPlayTime(h.seconds)}</small></span></span>`,
  )}</div>`;
}

/** 처치 / 도움 / 죽음 (여러 판이면 평균) */
function eadCell(e, a, d, games = 1) {
  const v = (x) => (games > 1 ? fmtAvg(x / games) : String(x));
  return html`<div class="kda"><span>${v(e)} / ${v(a)} / <em>${v(d)}</em></span></div>`;
}

function topHeroes(s, n = 3) {
  return [...s.heroes.values()].filter((h) => h.games > 0).sort((a, b) => b.games - a.games || b.seconds - a.seconds).slice(0, n);
}

/** 내전 한 판 = 가로로 긴 한 줄 */
function row(ctx, m) {
  const team = (t) => m.players.filter((p) => p.team === t);
  const label = (t) => (m.winner === t ? '승' : isDraw(m) ? '무' : m.winner === 0 ? '미정' : '패');
  return html`<a class="mrow" href="${owMatchUrl(m.id)}">
    <div class="mr-meta"><span class="mr-top"><span class="fmt">${FORMAT_NAMES[owFormat(m)]}</span><b>${m.map || '맵 모름'}</b></span><small>${m.mode} · ${fmtDuration(m.duration)}</small><small class="muted">${ctx.dates.time(m.createdAt)} · ${ctx.dates.ago(m.createdAt)}</small></div>
    <div class="mr-score"><b>${m.score[0]} : ${m.score[1]}</b><small class="${m.winner ? 'win-blue' : 'muted'}">${m.winner ? `${m.winner}팀 승리` : isDraw(m) ? '무승부' : '승패 미정'}</small></div>
    <div class="mr-teams">${[1, 2].map(
      (t) => html`<div class="mr-team ${m.winner === t ? 'won' : m.winner === 0 ? 'draw' : 'lost'}"><span class="mr-label">${t}팀 ${label(t)}</span>
        <ul>${team(t).map((p) => html`<li title="${p.name} · ${p.hero}">${ctx.owh?.portrait(p.hero) ? heroIcon(ctx.owh, p.hero, 22) : roleBadge(p.role)}<span>${p.name}</span></li>`)}</ul></div>`,
    )}</div>
  </a>`;
}

export function owRankingPage(ctx) {
  const { stats, matches } = ctx.ow;
  if (!stats.totalMatches) {
    return page(ctx, {
      title: '오버워치 랭킹',
      active: 'ranking',
      body: html`<h1>오버워치 내전 랭킹</h1>${formatTabs(ctx, '/ow')}${emptyState(
        '아직 기록된 오버워치 내전이 없어요',
        html`방장이 커스텀 게임에 떡잎.gg 워크샵 스크립트를 넣고 <a href="/collector#overwatch">수집기</a>를 켜두면 자동으로 기록돼요.`,
      )}`,
    });
  }
  const rankRow = (s, i, ranked) => html`<tr>
    <td class="rank ${ranked && i < 3 ? `r${i + 1}` : ''}">${ranked ? i + 1 : '-'}</td>
    <td><div class="who">${owPlayerName(s, { linkedName: ctx.linkedName(s.key) })}${streakBadge(s.streak)}${titleBadges(s.titles.slice(0, 1))}</div></td>
    <td class="num rating"><b>${s.rating}</b></td>
    <td class="rec hide-sm">${s.wins}승 ${s.losses}패${s.draws ? ` ${s.draws}무` : ''}</td>
    <td>${winRateCell(s.wins, s.games)}</td>
    <td class="hide-sm">${eadCell(s.elims, s.assists, s.deaths, s.games)}</td>
    <td class="num"><span class="pir ${s.avgPir >= 110 ? 'good' : ''}">${s.avgPir}</span><small>MVP ${s.mvp}</small></td>
    <td class="hide-md num">${s.per10.damage != null ? fmtNum(s.per10.damage) : html`<span class="muted">-</span>`}${s.per10.healing != null ? html`<small>치유 ${fmtNum(s.per10.healing)}</small>` : ''}</td>
    <td class="hide-sm">${roleBadge(s.mainRole)}</td>
    <td class="hide-sm"><div class="most">${topHeroes(s).map((h) => heroIcon(ctx.owh, h.hero, 26))}</div></td>
    <td class="hide-md">${resultDots(s.recent)}</td>
  </tr>`;
  const sortFns = { rating: (s) => s.rating, winRate: (s) => s.winRate, pir: (s) => s.avgPir };
  const table = (rows, ranked) => html`<div class="table-wrap"><table class="rank-table">
    <thead><tr><th>#</th><th>플레이어</th>${sortTh(ctx, 'rating', '점수', { def: 'rating', cls: 'num' })}<th class="hide-sm">전적</th>${sortTh(ctx, 'winRate', '승률', { def: 'rating' })}<th class="hide-sm">처치/도움/죽음</th>${sortTh(ctx, 'pir', '평균 PIR', { def: 'rating', cls: 'num' })}<th class="hide-md num">10분당 피해</th><th class="hide-sm">역할</th><th class="hide-sm">모스트</th><th class="hide-md">최근 10판</th></tr></thead>
    <tbody>${sortRows(rows, ctx, sortFns, 'rating').map((s, i) => rankRow(s, i, ranked))}</tbody>
  </table></div>`;
  const top = stats.ranked[0];
  return page(ctx, {
    title: '오버워치 랭킹',
    active: 'ranking',
    body: html`
<h1>오버워치 내전 랭킹</h1>
${formatTabs(ctx, '/ow')}
<div class="cards">
  <div class="card"><small>기록된 내전</small><b>${stats.totalMatches}판</b></div>
  <div class="card"><small>참가한 사람</small><b>${stats.players.size}명</b></div>
  <div class="card"><small>마지막 내전</small><b>${ctx.dates.ago(stats.lastMatchAt)}</b></div>
  <div class="card"><small>현재 1등</small><b>${top ? top.name : '-'}</b></div>
</div>
${stats.ranked.length ? table(stats.ranked, true) : html`<p class="muted">아직 ${stats.minRankedGames}판 이상 한 사람이 없어서 순위가 없어요.</p>`}
${stats.unranked.length ? html`<h2>배치 중 <small class="muted">${stats.minRankedGames}판부터 순위에 올라가요</small></h2>${table(stats.unranked, false)}` : ''}
<p class="muted small">점수는 롤과 따로 1000점에서 시작해요. 전체 · 5대5 · 6대6 탭은 각각 그 판들로만 따로 계산해요. 처치/도움/죽음은 한 판 평균이에요. 10분당 피해는 탱커·딜러로 한 판만, 치유는 지원가로 한 판만 모아서 계산해요 (그 판에서 가장 오래 한 영웅 기준).</p>
<h2>최근 내전 <a class="more" href="/ow/matches${tabQuery(ctx)}">전체 보기</a></h2>
<div class="mrows">${matches.slice(0, 5).map((m) => row(ctx, m))}</div>`,
  });
}

export function owMatchesPage(ctx, { matches, page: p, pages, showHidden }) {
  return page(ctx, {
    title: '오버워치 최근 내전',
    active: 'matches',
    body: html`
<h1>${showHidden ? '숨긴 오버워치 내전' : '오버워치 최근 내전'}</h1>
${formatTabs(ctx, '/ow/matches')}
${ctx.user?.isAdmin
  ? html`<div class="admin-row small"><a href="/ow/matches${tabQuery(ctx, showHidden ? '' : 'hidden=1')}">${showHidden ? '← 최근 내전으로' : '숨긴 내전 보기'}</a>
  <form method="post" action="/ow/reparse-all"><input type="hidden" name="_csrf" value="${ctx.csrf}"><button class="link-btn" type="submit" title="저장된 원본 로그로 모든 오버워치 내전을 지금 방식으로 다시 계산해요">모든 내전 다시 분석</button></form></div>`
  : ''}
${matches.length ? html`<div class="mrows">${groupedByDay(ctx, matches, (m) => row(ctx, m))}</div>` : emptyState('기록된 내전이 없어요', html`<a href="/collector#overwatch">수집기 안내</a>를 확인해 주세요.`)}
${pages > 1
  ? html`<nav class="pager" aria-label="페이지">${p > 1 ? html`<a href="${tabQuery(ctx, `page=${p - 1}${showHidden ? '&hidden=1' : ''}`)}">← 이전</a>` : html`<span></span>`}<span>${p} / ${pages}</span>${p < pages ? html`<a href="${tabQuery(ctx, `page=${p + 1}${showHidden ? '&hidden=1' : ''}`)}">다음 →</a>` : html`<span></span>`}</nav>`
  : ''}`,
  });
}

export function owMatchPage(ctx, m) {
  const d = ctx.data.ow[owFormat(m)].stats.deltas.get(m.id) || {};
  const highlights = matchHighlights(m);
  const pr = owMatchPir(m);
  const teamBox = (t) => {
    const team = m.players.filter((p) => p.team === t);
    const won = m.winner === t;
    const sum = (k) => team.reduce((a, p) => a + (p[k] || 0), 0);
    return html`<section class="team-box ${t === 1 ? 'blue' : 'red'} ${won ? 'won' : m.winner === 0 ? 'draw' : 'lost'}">
  <header>
    <h2>${won ? '승리' : isDraw(m) ? '무승부' : m.winner === 0 ? '승패 미정' : '패배'} <small>${t}팀</small></h2>
    <div class="team-sum">처치 ${sum('elims')} · 피해 ${fmtNum(sum('damage'))} · 치유 ${fmtNum(sum('healing'))}</div>
  </header>
  <div class="table-wrap"><table class="mt mt-ow">
    <thead><tr><th class="c-player">플레이어</th><th class="c-hero">영웅</th><th class="c-ead">처치/도움/죽음</th><th class="num c-dmg">피해</th><th class="num hide-sm c-heal">치유</th><th class="num hide-md c-block">막은 피해</th><th class="num hide-md c-ult">궁</th><th class="num c-pir">PIR</th><th class="num c-delta">점수</th></tr></thead>
    <tbody>${team.map(
      (p) => html`<tr>
      <td><div class="who">${roleBadge(p.role)}${owPlayerName(p, { linkedName: ctx.linkedName(p.key) })}${mvpBadge(pr.get(p.key))}</div></td>
      <td>${heroesCell(ctx, p)}</td>
      <td>${eadCell(p.elims, p.assists, p.deaths)}</td>
      <td class="num">${fmtNum(p.damage)}</td>
      <td class="num hide-sm">${fmtNum(p.healing)}</td>
      <td class="num hide-md">${fmtNum(p.blocked)}</td>
      <td class="num hide-md">${p.ults}</td>
      <td class="num">${pirCell(pr.get(p.key), p.role)}</td>
      <td class="num">${delta(d[p.key])}</td>
    </tr>`,
    )}</tbody>
  </table></div>
</section>`;
  };

  return page(ctx, {
    title: `오버워치 · ${m.map} ${ctx.dates.date(m.createdAt)}`,
    active: 'matches',
    body: html`
${m.meta?.hidden ? html`<p class="notice warn">숨긴 내전이에요. 랭킹과 전적에 들어가지 않아요.</p>` : ''}
<div class="match-head">
  <h1>${m.map || '맵 모름'} <small>${FORMAT_NAMES[owFormat(m)]} · ${m.mode} · ${fmtDuration(m.duration)}</small></h1>
  <p class="muted">${ctx.dates.date(m.createdAt)}${ctx.uploaderName ? ` · 올린 사람 ${ctx.uploaderName}` : ''}</p>
</div>
<div class="scoreline">
  <span class="${m.winner === 1 ? 'won' : ''}">1팀${m.winner === 1 ? ' 승리' : ''}</span><b>${m.score[0]} : ${m.score[1]}</b><span class="${m.winner === 2 ? 'won' : ''}">${m.winner === 2 ? '승리 ' : ''}2팀</span>
</div>
${m.fights?.count ? html`<p class="muted small center">한타 ${m.fights.count}번 · 1팀 ${m.fights.won[1]}승 · 2팀 ${m.fights.won[2]}승</p>` : ''}
${m.winnerSource === 'objective' ? html`<p class="muted small center">팀 점수가 같아서 경기 끝 순간의 화물 진행도로 승패를 판정했어요.</p>` : ''}
${m.winnerSource === 'manual' ? html`<p class="muted small center">승패를 직접 정한 판이에요.</p>` : ''}
${m.winner === 0 && !isDraw(m)
  ? html`<p class="notice warn">${ctx.user?.isAdmin ? html`승패를 알 수 없는 판이에요. 이긴 팀을 골라주면 랭킹에 반영돼요. (아래 <b>승패 정하기</b>)` : '승패를 알 수 없는 판이에요. 관리자가 승패를 정하면 랭킹에 반영돼요.'}</p>`
  : ''}
${highlights.length
  ? html`<div class="panel highlights"><h3>이 판의 명장면 · 흑역사</h3><ul>${highlights.map(
      (h) => html`<li class="${h.kind}"><span class="hl-icon" aria-hidden="true">${h.icon}</span>${heroIcon(ctx.owh, h.who.hero, 20, { fallback: 'none' })}${owPlayerName(h.who)}<span>${h.text}</span></li>`,
    )}</ul></div>`
  : ''}
${teamBox(1)}
${teamBox(2)}
${owPirExplainer(m)}
${ctx.user?.isAdmin
  ? html`<details class="edit" ${m.winner === 0 ? html`open` : ''}>
  <summary>승패 정하기 (관리자)${m.winner === 0 ? '' : ' · 틀렸을 때'}</summary>
  <form method="post" action="${owMatchUrl(m.id)}/winner" class="winner-form">
    <input type="hidden" name="_csrf" value="${ctx.csrf}">
    <button class="btn" name="winner" value="1" type="submit">1팀 승리</button>
    <button class="btn" name="winner" value="2" type="submit">2팀 승리</button>
    <button class="btn" name="winner" value="0" type="submit">무승부</button>
  </form>
</details>`
  : ''}
${ctx.user?.isAdmin
  ? html`<form method="post" action="/matches/${encodeURIComponent(m.id)}/${m.meta?.hidden ? 'unhide' : 'hide'}" class="admin-row">
  <input type="hidden" name="_csrf" value="${ctx.csrf}">
  <span class="muted small">관리자</span>
  <button class="btn ${m.meta?.hidden ? '' : 'danger'}" type="submit">${m.meta?.hidden ? '다시 보이기' : '이 내전 숨기기 (기록에서 빼기)'}</button>
  <button class="btn" type="submit" formaction="/matches/${encodeURIComponent(m.id)}/reparse">다시 분석</button>
</form>`
  : ''}`,
  });
}

// 영웅별 특수 기록
function heroSpecial(h) {
  if (h.hero === '아나' && h.games) {
    const acc = h.sleepShots ? Math.min(100, Math.round((h.sleeps / h.sleepShots) * 100)) : null;
    return `판당 ${fmtAvg(h.sleeps / h.games)}명 재움${acc != null ? ` · 수면총 명중률 ${acc}%` : ''}`;
  }
  if (h.hero === '메르시' && h.games) return `판당 부활 ${fmtAvg(h.rez / h.games)}번`;
  return '';
}

const FUN_LABELS = [
  ['sleeps', '🛌', '수면총으로 재운 횟수'],
  ['rez', '😇', '부활시킨 횟수'],
  ['ultKills', '⚡', '궁으로 처치'],
  ['meleeKills', '👊', '근접 공격 마무리'],
  ['envKills', '👋', '맵 밖으로 배웅'],
  ['slept', '😴', '잠든 횟수'],
  ['ultDeaths', '💥', '궁 쓰고 3초 안에 사망'],
  ['envDeaths', '🕳️', '낙사'],
];

/** 10분당 기록 카드: 역할에 맞는 판만 집계했다는 걸 같이 보여준다 */
function per10Card(label, roles, value, games) {
  return html`<div class="card"><small>${label} <span class="muted">(${roles})</span></small>${value != null
    ? html`<b>${fmtNum(value)}</b><small class="muted">${roles}로 ${games}판 기준</small>`
    : html`<b class="muted">-</b><small class="muted">${roles}로 한 판이 아직 없어요</small>`}</div>`;
}

export function owPlayerPage(ctx, s) {
  const { data } = ctx;
  const { stats } = ctx.ow;
  const link = data.links.get(s.key);
  const linkedName = ctx.linkedName(s.key);
  const mine = link && ctx.user && link.discordId === ctx.user.uid;
  const heroes = [...s.heroes.values()].sort((a, b) => b.games - a.games || b.seconds - a.seconds);
  const roles = ['TANK', 'DAMAGE', 'SUPPORT'].filter((r) => s.roles.has(r)).map((r) => [r, s.roles.get(r)]);
  const mates = relationList(s.mates, stats.players);
  const opps = relationList(s.opponents, stats.players);
  const mateSplit = splitRelations(mates);
  const oppSplit = splitRelations(opps);
  const fun = FUN_LABELS.filter(([k]) => s.fun[k] > 0);
  const relTable = (title, rows, empty) => html`<div class="panel">
    <h3>${title}</h3>
    ${rows.length
      ? html`<ul class="rel">${rows.map(
          (r) => html`<li>${owPlayerName(r.player || { key: r.puuid, name: '?' })}<span class="muted">${r.wins}승 ${r.games - r.wins}패</span>${winRateCell(r.wins, r.games)}</li>`,
        )}</ul>`
      : html`<p class="muted small">${empty}</p>`}
  </div>`;
  const recent = s.history.slice(-30).reverse();
  const recentRow = (h) => {
    const m = data.byId.get(h.matchId);
    const p = m?.players.find((x) => x.key === s.key);
    if (!m || !p) return '';
    return html`<a class="prow ${h.draw ? '' : h.win ? 'w' : 'l'}" href="${owMatchUrl(m.id)}">
      <div class="pr-res"><b>${h.draw ? (isDraw(m) ? '무승부' : '승패 미정') : h.win ? '승리' : '패배'}</b><small>${ctx.dates.ago(m.createdAt)}</small><small>${fmtDuration(m.duration)}</small></div>
      <div class="pr-champ">${heroIcon(ctx.owh, p.hero, 40, { fallback: 'none' })}<div><span class="hero-main">${p.hero}${p.heroes.length > 1 ? html` <small class="muted">+ ${p.heroes.slice(1).map((h) => h.hero).join(', ')}</small>` : ''}</span><small class="muted">${m.map}</small></div></div>
      <div class="pr-kda">${eadCell(p.elims, p.assists, p.deaths)}<small class="pr-pir">PIR ${h.pir} · ${h.pirRank}위 ${h.mvp ? html`<span class="badge mvp">MVP</span>` : h.ace ? html`<span class="badge ace">ACE</span>` : ''}</small></div>
      <div class="pr-misc hide-sm"><span>피해 ${fmtNum(p.damage)}</span><span>치유 ${fmtNum(p.healing)}</span></div>
      <div class="pr-items hide-sm muted small">${m.score[0]} : ${m.score[1]}</div>
      <div class="pr-delta">${delta(h.delta)}</div>
    </a>`;
  };

  return page(ctx, {
    title: s.name,
    active: 'ranking',
    body: html`
${formatTabs(ctx, owPlayerUrl(s.key))}
<section class="profile">
  <div class="profile-main">
    <h1>${s.name}</h1>
    ${s.titles.length ? html`<div class="titles">${titleBadges(s.titles)}</div>` : ''}
    ${blurbBox(owPlayerBlurb(s, stats))}
    <p class="muted">${linkedName ? html`디스코드 <b>@${linkedName}</b> · ` : ''}${s.rank ? html`<b class="accent">${s.rank}위</b>` : html`배치 중 (${s.games}/${stats.minRankedGames}판)`} · 주 역할 ${ROLE_NAMES[s.mainRole] || '-'} · 마지막 내전 ${ctx.dates.ago(s.lastPlayed)}</p>
    <div class="link-row">
      ${ctx.user && !link ? html`<form method="post" action="${owPlayerUrl(s.key)}/link"><input type="hidden" name="_csrf" value="${ctx.csrf}"><button class="btn" type="submit">내 오버워치 계정이에요</button></form>` : ''}
      ${link && (mine || ctx.user?.isAdmin) ? html`<form method="post" action="${owPlayerUrl(s.key)}/unlink"><input type="hidden" name="_csrf" value="${ctx.csrf}"><button class="link-btn" type="submit">디스코드 연결 끊기</button></form>` : ''}
    </div>
  </div>
  <div class="profile-score">
    <div><small>점수</small><b>${s.rating}</b><small class="muted">최고 ${s.peak}</small></div>
    <div><small>전적</small><b>${s.wins}승 ${s.losses}패${s.draws ? ` ${s.draws}무` : ''}</b>${winRateCell(s.wins, s.games)}</div>
    <div><small>최근</small>${resultDots(s.recent)}${streakBadge(s.streak)}</div>
  </div>
</section>
${s.history.length >= 2 ? html`<div class="panel"><h3>점수 변화</h3>${ratingChart(s.history)}</div>` : ''}
<div class="cards">
  <div class="card"><small>평균 처치/도움/죽음</small>${eadCell(s.elims, s.assists, s.deaths, s.games)}</div>
  <div class="card"><small>평균 PIR <span class="muted">(판 평균 100)</span></small><b>${s.avgPir}</b><small class="muted">MVP ${s.mvp} · ACE ${s.ace} · 평균 ${fmtAvg(s.avgPirRank)}위</small></div>
  ${per10Card('10분당 피해', '탱커·딜러', s.per10.damage, s.byRole.damage.games)}
  ${per10Card('10분당 치유', '지원가', s.per10.healing, s.byRole.healing.games)}
  ${per10Card('10분당 막은 피해', '탱커', s.per10.blocked, s.byRole.blocked.games)}
  <div class="card"><small>총 플레이 시간</small><b>${fmtPlayTime(s.seconds)}</b></div>
</div>
${fun.length
  ? html`<div class="panel"><h3>기록실 <small class="muted">누적</small></h3><div class="fun-grid">${fun.map(
      ([k, icon, label]) => html`<div class="fun"><span aria-hidden="true">${icon}</span><b>${s.fun[k]}</b><small>${label}</small></div>`,
    )}</div></div>`
  : ''}
<div class="grid2">
  <div class="panel span2">
    <h3>영웅</h3>
    <div class="table-wrap"><table class="small-table">
      <thead><tr><th>영웅</th><th class="num">판수</th><th>승률</th><th class="num hide-sm">플레이 시간</th><th>평균 처치/도움/죽음</th><th class="hide-sm">특수 기록</th></tr></thead>
      <tbody>${heroes.slice(0, 12).map(
        (h) => html`<tr><td><div class="champ-name">${heroIcon(ctx.owh, h.hero, 24, { fallback: 'none' })}${roleBadge(h.role)}<span>${h.hero}</span></div></td><td class="num">${h.games}</td><td>${h.games ? winRateCell(h.wins, h.games) : html`<span class="muted small">잠깐 플레이</span>`}</td><td class="num hide-sm">${fmtPlayTime(h.seconds)}</td><td>${h.games ? eadCell(h.elims, h.assists, h.deaths, h.games) : ''}</td><td class="hide-sm small muted">${heroSpecial(h)}</td></tr>`,
      )}</tbody>
    </table></div>
  </div>
  <div class="panel">
    <h3>역할</h3>
    ${roles.length
      ? html`<div class="table-wrap"><table class="small-table"><thead><tr><th>역할</th><th class="num">판수</th><th>승률</th></tr></thead>
        <tbody>${roles.map(([r, v]) => html`<tr><td><div class="champ-name">${roleBadge(r)}<span>${ROLE_NAMES[r]}</span></div></td><td class="num">${v.games}</td><td>${winRateCell(v.wins, v.games)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="muted small">역할 기록이 없어요.</p>`}
  </div>
  ${relTable('같은 팀일 때 잘 이기는 사람', mateSplit.good, '같은 팀으로 2판 이상 해서 50% 넘게 이긴 사람이 아직 없어요.')}
  ${relTable('같은 팀일 때 잘 지는 사람', mateSplit.bad, '같은 팀으로 2판 이상 해서 50% 아래로 진 사람이 아직 없어요.')}
  ${relTable('상대로 만나면 잘 이기는 사람', oppSplit.good, '상대로 2판 이상 만나서 50% 넘게 이긴 사람이 아직 없어요.')}
  ${relTable('천적 (상대로 만나면 잘 지는 사람)', oppSplit.bad, '상대로 2판 이상 만나서 50% 아래로 진 사람이 아직 없어요.')}
</div>
<h2>최근 내전</h2>
<div class="plist">${recent.map(recentRow)}</div>`,
  });
}

export function owHeroesPage(ctx) {
  const { stats } = ctx.ow;
  const total = Math.max(1, stats.totalMatches);
  return page(ctx, {
    title: '오버워치 영웅',
    active: 'heroes',
    body: html`
<h1>영웅 통계 <small class="muted">우리 내전 ${stats.totalMatches}판 기준 · 가장 오래 한 영웅으로 계산</small></h1>
${formatTabs(ctx, '/ow/heroes')}
${stats.heroes.length
  ? html`<div class="table-wrap"><table class="rank-table">
  <thead><tr><th>영웅</th>${sortTh(ctx, 'games', '판수', { def: 'games', cls: 'num' })}${sortTh(ctx, 'pick', '픽률', { def: 'games', cls: 'num' })}${sortTh(ctx, 'winRate', '승률', { def: 'games' })}<th class="num hide-sm">플레이 시간</th><th class="hide-sm">제일 많이 한 사람</th></tr></thead>
  <tbody>${sortRows(stats.heroes, ctx, { games: (h) => h.games, pick: (h) => h.matches.size, winRate: (h) => (h.games ? h.winRate : -1) }, 'games').map((h) => {
    const [bestKey, bestGames] = [...h.players.entries()].sort((a, b) => b[1] - a[1])[0] || [];
    const best = bestKey ? stats.players.get(bestKey) : null;
    return html`<tr>
      <td><div class="champ-name">${heroIcon(ctx.owh, h.hero, 28, { fallback: 'none' })}${roleBadge(h.role)}<span>${h.hero}</span></div></td>
      <td class="num">${h.games}</td>
      <td class="num" title="이 영웅이 나온 판 비율 (양 팀이 같이 골라도 한 판)">${fmtPct(h.matches.size, total)}</td>
      <td>${h.games ? winRateCell(h.wins, h.games) : html`<span class="muted">-</span>`}</td>
      <td class="num hide-sm">${fmtPlayTime(h.seconds)}</td>
      <td class="hide-sm">${best ? html`${owPlayerName(best)} <small class="muted">${bestGames}판</small>` : ''}</td>
    </tr>`;
  })}</tbody>
</table></div>`
  : emptyState('아직 기록이 없어요', '내전이 기록되면 영웅별 승률이 보여요.')}`,
  });
}

/** 5대5/6대6 탭에서 한 판도 없는 사람 */
export function owPlayerEmptyPage(ctx, s) {
  return page(ctx, {
    title: s.name,
    active: 'ranking',
    body: html`${formatTabs(ctx, owPlayerUrl(s.key))}
<h1>${s.name}</h1>
${emptyState(`${FORMAT_NAMES[ctx.owTab]} 기록이 없어요`, html`<a href="${owPlayerUrl(s.key)}">전체 기록 보기</a>`)}`,
  });
}
