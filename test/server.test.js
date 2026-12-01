import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csrfToken, makeUploadKey } from '../src/auth.js';
import { makeLcuGame, makeOwLog, OW_TEAM1, OW_TEAM2, puuidOf, startApp } from './helpers.js';

const upload = (base, key, game) =>
  fetch(`${base}/api/collector/matches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ game }),
  });

const form = (obj) => ({
  method: 'POST',
  redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(obj).toString(),
});

test('개발 모드: 업로드, 중복, 페이지, 라인 수정, 숨기기, 디스코드 알림', async () => {
  const hooks = [];
  const fakeFetch = async (url, init) => {
    hooks.push({ url, body: JSON.parse(init.body) });
    return new Response(null, { status: 204 });
  };
  const t = await startApp({ UPLOAD_KEY: 'shared-key', DISCORD_WEBHOOK_URL: 'https://discord.test/hook' }, { fetch: fakeFetch });
  try {
    const game = makeLcuGame({ gameId: 42, blue: ['쌈무', '나', '다', '라', '마'], winner: 100 });

    assert.equal((await upload(t.base, 'wrong', game)).status, 401);
    const created = await upload(t.base, 'shared-key', game);
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { status: 'created', id: 'KR_42', url: 'http://tteongnip.test/matches/KR_42' });
    const dup = await upload(t.base, 'shared-key', game);
    assert.equal((await dup.json()).status, 'duplicate');
    const ranked = await upload(t.base, 'shared-key', makeLcuGame({ gameId: 43, gameType: 'MATCHED_GAME' }));
    assert.equal((await ranked.json()).status, 'ignored');
    const bad = await fetch(`${t.base}/api/collector/matches`, { method: 'POST', headers: { authorization: 'Bearer shared-key' }, body: '{' });
    assert.equal(bad.status, 400);

    await t.app.drain();
    assert.equal(hooks.length, 1);
    assert.equal(hooks[0].url, 'https://discord.test/hook');
    const embed = hooks[0].body.embeds[0];
    assert.match(embed.title, /내전 결과/);
    assert.match(embed.fields[0].name, /승리/);
    assert.match(embed.fields[0].value, /\*\*아트록스\*\* 쌈무 · 3\/2\/5 \(\+20\)/);
    assert.deepEqual(hooks[0].body.allowed_mentions, { parse: [] });

    const home = await (await fetch(`${t.base}/`)).text();
    assert.match(home, /내전 랭킹/);
    assert.match(home, /쌈무/);
    assert.match(home, /배치 중/);

    const matchRes = await fetch(`${t.base}/matches/KR_42`);
    assert.equal(matchRes.status, 200);
    assert.match(matchRes.headers.get('content-security-policy'), /default-src 'self'/);
    const matchHtml = await matchRes.text();
    assert.match(matchHtml, /MVP/);
    assert.match(matchHtml, /아트록스/);
    assert.match(matchHtml, /라인 고치기 \(관리자\)/);

    const player = await fetch(`${t.base}/players/${puuidOf('쌈무')}`);
    assert.equal(player.status, 200);
    const lolPlayerHtml = await player.text();
    assert.match(lolPlayerHtml, /쌈무<span class="tag">#KR1/);
    assert.match(lolPlayerHtml, /class="blurb/);
    assert.match(matchHtml, /명장면 · 흑역사/);
    assert.equal((await fetch(`${t.base}/players/nobody`)).status, 404);
    assert.equal((await fetch(`${t.base}/champions`)).status, 200);
    assert.equal((await fetch(`${t.base}/matches`)).status, 200);

    const search = await fetch(`${t.base}/search?q=쌈`, { redirect: 'manual' });
    assert.equal(search.status, 303);
    assert.equal(search.headers.get('location'), `/players/${puuidOf('쌈무')}`);

    // 라인 수정: CSRF 토큰 없으면 거절
    assert.equal((await fetch(`${t.base}/matches/KR_42/positions`, form({ pos_1: 'UTILITY' }))).status, 403);
    const csrf = csrfToken('dev', 'test-secret');
    const edit = await fetch(`${t.base}/matches/KR_42/positions`, form({ _csrf: csrf, pos_1: 'UTILITY', pos_5: 'TOP' }));
    assert.equal(edit.status, 303);
    const edited = await t.db.getMatch('KR_42');
    assert.equal(edited.players[0].position, 'UTILITY');
    assert.equal(edited.players[4].position, 'TOP');

    // 계정 연결
    assert.equal((await fetch(`${t.base}/players/${puuidOf('쌈무')}/link`, form({ _csrf: csrf }))).status, 303);
    assert.match(await (await fetch(`${t.base}/`)).text(), /@개발 모드/);

    // 숨기기 (개발 모드에서는 모두 관리자)
    assert.equal((await fetch(`${t.base}/matches/KR_42/hide`, form({ _csrf: csrf }))).status, 303);
    assert.match(await (await fetch(`${t.base}/`)).text(), /아직 기록된 내전이 없어요/);
    assert.match(await (await fetch(`${t.base}/matches/KR_42`)).text(), /숨긴 내전이에요/);
    assert.match(await (await fetch(`${t.base}/matches?hidden=1`)).text(), /쌈무/);
    await fetch(`${t.base}/matches/KR_42/unhide`, form({ _csrf: csrf }));
    assert.match(await (await fetch(`${t.base}/`)).text(), /쌈무/);

    const nf = await fetch(`${t.base}/no/such/page`);
    assert.equal(nf.status, 404);
    assert.equal((await fetch(`${t.base}/healthz`)).status, 200);
    assert.match(await (await fetch(`${t.base}/robots.txt`)).text(), /Disallow: \//);
    assert.equal((await fetch(`${t.base}/static/style.css`)).status, 200);
    assert.equal((await fetch(`${t.base}/static/nope.css`)).status, 404);
    assert.equal((await fetch(`${t.base}/static/..%2Fpackage.json`)).status, 404);
    const script = await fetch(`${t.base}/collector/collector.mjs`);
    assert.equal(script.status, 200);
    assert.match(await script.text(), /떡잎\.gg 수집기/);
  } finally {
    await t.close();
  }
});

function discordMock({ member = true, memberStatus = 200 } = {}) {
  const calls = [];
  const fetchMock = async (url, init = {}) => {
    calls.push(String(url));
    const u = String(url);
    if (u.endsWith('/oauth2/token')) {
      assert.equal(new URLSearchParams(String(init.body)).get('code'), 'good-code');
      return Response.json({ access_token: 'at', token_type: 'Bearer' });
    }
    if (u.endsWith('/users/@me')) return Response.json({ id: '777', username: 'ssammu', global_name: '쌈무', avatar: 'av' });
    if (u.includes('/users/@me/guilds/999/member')) {
      return member ? Response.json({ nick: '서버닉', roles: [] }, { status: memberStatus }) : Response.json({ code: 10004 }, { status: 404 });
    }
    throw new Error(`unexpected ${u}`);
  };
  return { fetchMock, calls };
}

const AUTH_ENV = { DISCORD_CLIENT_ID: 'cid', DISCORD_CLIENT_SECRET: 'csecret', DISCORD_GUILD_ID: '999', ADMIN_DISCORD_IDS: '1' };

async function loginFlow(base, next = '/matches') {
  const start = await fetch(`${base}/auth/discord?next=${encodeURIComponent(next)}`, { redirect: 'manual' });
  assert.equal(start.status, 303);
  const location = new URL(start.headers.get('location'));
  assert.equal(location.origin + location.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(location.searchParams.get('client_id'), 'cid');
  assert.equal(location.searchParams.get('redirect_uri'), 'http://tteongnip.test/auth/callback');
  assert.equal(location.searchParams.get('scope'), 'identify guilds.members.read');
  const oauthCookie = start.headers.getSetCookie()[0].split(';')[0];
  const state = location.searchParams.get('state');
  return { oauthCookie, state };
}

test('디스코드 로그인: 멤버만 들어오고, 개인 수집기 키를 받는다', async () => {
  const { fetchMock } = discordMock();
  const t = await startApp(AUTH_ENV, { fetch: fetchMock });
  try {
    const home = await fetch(`${t.base}/`, { redirect: 'manual' });
    assert.equal(home.status, 303);
    assert.equal(home.headers.get('location'), '/login?next=%2F');
    assert.equal((await fetch(`${t.base}/matches/KR_1/hide`, { method: 'POST', redirect: 'manual' })).status, 401);
    const loginHtml = await (await fetch(`${t.base}/login?next=/matches`)).text();
    assert.match(loginHtml, /디스코드로 로그인/);
    assert.match(loginHtml, /\/auth\/discord\?next=%2Fmatches/);

    // state가 다르면 거절
    const { oauthCookie, state } = await loginFlow(t.base);
    const wrong = await fetch(`${t.base}/auth/callback?code=good-code&state=nope`, { headers: { cookie: oauthCookie }, redirect: 'manual' });
    assert.equal(wrong.status, 400);

    const cb = await fetch(`${t.base}/auth/callback?code=good-code&state=${state}`, { headers: { cookie: oauthCookie }, redirect: 'manual' });
    assert.equal(cb.status, 303);
    assert.equal(cb.headers.get('location'), '/matches');
    const session = cb.headers.getSetCookie().find((c) => c.startsWith('tn_session='));
    assert.match(session, /HttpOnly/);
    const cookie = session.split(';')[0];

    const page = await fetch(`${t.base}/`, { headers: { cookie } });
    assert.equal(page.status, 200);
    const pageHtml = await page.text();
    assert.match(pageHtml, /서버닉/);
    assert.doesNotMatch(pageHtml, /class="me-admin"/); // 777은 관리자가 아님
    assert.doesNotMatch(pageHtml, /누구나 볼 수 있어요/);

    const collectorHtml = await (await fetch(`${t.base}/collector`, { headers: { cookie } })).text();
    assert.match(collectorHtml, /내 디스코드 ID: <code class="uid">777<\/code> · 관리자 아님/);

    // 개인 수집기 파일
    const bat = await fetch(`${t.base}/collector/tteongnip-collector.bat`, { headers: { cookie } });
    assert.equal(bat.status, 200);
    assert.match(bat.headers.get('content-disposition'), /tteongnip-collector\.bat/);
    const batText = await bat.text();
    const key = makeUploadKey('777', 'test-secret');
    assert.ok(batText.includes(`set "TTEONGNIP_KEY=${key}"`));
    assert.ok(batText.includes('set "TTEONGNIP_SERVER=http://tteongnip.test"'));
    assert.ok(batText.includes('\r\n'));
    assert.ok(!/[^\r]\n/.test(batText), '배치 파일은 줄바꿈이 CRLF여야 해요');
    assert.ok(/^[\x00-\x7F]*$/.test(batText), '배치 파일은 영어(ASCII)로만 써야 한국어 Windows에서 안 깨져요');
    assert.ok(batText.includes('if not defined NODE if exist "%ProgramFiles%\\nodejs\\node.exe"'));
    assert.ok(batText.includes('"%NODE%" "%SCRIPT%"'));

    const ping = await fetch(`${t.base}/api/collector/ping`, { headers: { authorization: `Bearer ${key}` } });
    assert.deepEqual((await ping.json()).uploader, '서버닉');
    const fake = makeUploadKey('777', 'other-secret');
    assert.equal((await fetch(`${t.base}/api/collector/ping`, { headers: { authorization: `Bearer ${fake}` } })).status, 401);

    const up = await upload(t.base, key, makeLcuGame({ gameId: 77 }));
    assert.equal(up.status, 201);
    assert.match(await (await fetch(`${t.base}/matches/KR_77`, { headers: { cookie } })).text(), /올린 사람 서버닉/);

    // 일반 멤버는 기록을 못 바꾼다 (숨기기, 라인, 승패, 다시 분석) 그리고 버튼도 안 보인다
    const csrf = csrfToken('777', 'test-secret');
    const asMember = (path, body) => fetch(`${t.base}${path}`, { ...form({ _csrf: csrf, ...body }), headers: { ...form({}).headers, cookie } });
    assert.equal((await asMember('/matches/KR_77/hide')).status, 403);
    assert.equal((await asMember('/matches/KR_77/positions', { pos_1: 'UTILITY' })).status, 403);
    assert.equal((await asMember('/matches/KR_77/reparse')).status, 403);
    const memberView = await (await fetch(`${t.base}/matches/KR_77`, { headers: { cookie } })).text();
    assert.doesNotMatch(memberView, /라인 고치기/);
    assert.doesNotMatch(memberView, /다시 분석/);
    const ow = await (await fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ log: makeOwLog({ score: [0, 0] }) }) })).json();
    assert.equal((await asMember(`/ow/matches/${ow.id}/winner`, { winner: '1' })).status, 403);
    const owView = await (await fetch(`${t.base}/ow/matches/${ow.id}`, { headers: { cookie } })).text();
    assert.match(owView, /관리자가 승패를 정하면/);
    assert.doesNotMatch(owView, /winner-form/);

    const out = await fetch(`${t.base}/logout`, { method: 'POST', headers: { cookie }, redirect: 'manual' });
    assert.match(out.headers.getSetCookie()[0], /tn_session=;.*Max-Age=0/);
  } finally {
    await t.close();
  }
});

test('디스코드 로그인: 서버 멤버가 아니면 막는다', async () => {
  const { fetchMock } = discordMock({ member: false });
  const t = await startApp(AUTH_ENV, { fetch: fetchMock });
  try {
    const { oauthCookie, state } = await loginFlow(t.base);
    const cb = await fetch(`${t.base}/auth/callback?code=good-code&state=${state}`, { headers: { cookie: oauthCookie }, redirect: 'manual' });
    assert.equal(cb.status, 403);
    assert.match(await cb.text(), /멤버만 들어올 수 있어요/);
    assert.equal(cb.headers.getSetCookie().some((c) => c.startsWith('tn_session=') && !c.startsWith('tn_session=;')), false);
  } finally {
    await t.close();
  }
});

test('다른 사이트 주소로 튕기지 않는다', async () => {
  const { fetchMock } = discordMock();
  const t = await startApp(AUTH_ENV, { fetch: fetchMock });
  try {
    const { oauthCookie, state } = await loginFlow(t.base, '//evil.example');
    const cb = await fetch(`${t.base}/auth/callback?code=good-code&state=${state}`, { headers: { cookie: oauthCookie }, redirect: 'manual' });
    assert.equal(cb.headers.get('location'), '/');
  } finally {
    await t.close();
  }
});

test('오버워치: 업로드, 페이지, 명장면, 계정 연결, 숨기기, 검색, 디스코드 알림', async () => {
  const hooks = [];
  const fakeFetch = async (url, init) => {
    hooks.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  };
  const t = await startApp({ UPLOAD_KEY: 'k', DISCORD_WEBHOOK_URL: 'https://discord.test/hook' }, { fetch: fakeFetch });
  const send = (body) =>
    fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', body: '{}' })).status, 401);
    const log = makeOwLog({ sleeps: 3 });
    const created = await send({ log, playedAt: Date.UTC(2030, 0, 1), file: 'Log-2026-11-26-20-00-00.txt' });
    assert.equal(created.status, 201);
    const body = await created.json();
    assert.equal(body.status, 'created');
    assert.match(body.url, /\/ow\/matches\/OW_/);
    assert.deepEqual(body.score, [3, 2]);
    assert.equal((await (await send({ log })).json()).status, 'duplicate');
    const half = await (await send({ log: makeOwLog({ complete: false }) })).json();
    assert.equal(half.status, 'ignored');
    assert.match(half.reason, /끝까지/);

    await t.app.drain();
    assert.equal(hooks.length, 1);
    assert.match(hooks[0].embeds[0].title, /오버워치 내전 \(5대5\) · 왕의 길 · 3 : 2/);
    assert.match(hooks[0].embeds[0].description, /아나장인\*\* 수면총으로 3명 재움/);
    assert.match(hooks[0].embeds[0].fields[0].value, /\*\*라인하르트\*\* 라인장인/);

    const rank = await (await fetch(`${t.base}/ow`)).text();
    assert.match(rank, /오버워치 내전 랭킹/);
    assert.match(rank, /아나장인/);
    assert.match(rank, /aria-current="true">오버워치/);
    // 롤 랭킹에는 섞이지 않는다
    assert.match(await (await fetch(`${t.base}/`)).text(), /아직 기록된 내전이 없어요/);

    const id = body.id;
    // 경기 시각은 서버가 파일 이름 + 경과 시간으로 계산 (수집기가 보낸 값보다 우선): 20:00:00 + [20:00:30] 경과 → 다음 날 16:00:30 한국
    assert.equal((await t.db.getMatch(id)).createdAt, Date.UTC(2026, 10, 27, 7, 0, 30));
    const matchHtml = await (await fetch(`${t.base}/ow/matches/${id}`)).text();
    assert.match(matchHtml, /명장면 · 흑역사/);
    assert.match(matchHtml, /수면총으로 3명 재움/);
    assert.match(matchHtml, /궁 쓰고 3초 안에 사망/);
    assert.match(matchHtml, /솜브라/);
    // 롤 주소로 들어오면 오버워치 주소로 보낸다
    const wrong = await fetch(`${t.base}/matches/${id}`, { redirect: 'manual' });
    assert.equal(wrong.headers.get('location'), `/ow/matches/${id}`);

    const playerUrl = `${t.base}/ow/players/${encodeURIComponent('아나장인')}`;
    const player = await fetch(playerUrl);
    assert.equal(player.status, 200);
    const playerHtml = await player.text();
    assert.match(playerHtml, /기록실/);
    assert.match(playerHtml, /class="blurb/);
    assert.match(playerHtml, /수면총으로 재운 횟수/);
    assert.match(playerHtml, /판당 3\.0명 재움 · 수면총 명중률 100%/);
    const tracerHtml = await (await fetch(`${t.base}/ow/players/${encodeURIComponent('트레이서')}`)).text();
    assert.match(tracerHtml, /주 역할 딜러/);
    assert.match(tracerHtml, /role-damage" title="딜러">딜/);
    assert.doesNotMatch(tracerHtml, /메인 딜러|메딜|서딜/);
    assert.equal((await fetch(`${t.base}/ow/players/${encodeURIComponent('없는사람')}`)).status, 404);
    assert.equal((await fetch(`${t.base}/ow/players/%E0%A4%A`)).status, 404);
    assert.match(await (await fetch(`${t.base}/ow/heroes`)).text(), /라인하르트/);
    assert.match(await (await fetch(`${t.base}/ow/matches`)).text(), /왕의 길/);

    const csrf = csrfToken('dev', 'test-secret');
    assert.equal((await fetch(`${playerUrl}/link`, form({ _csrf: csrf }))).status, 303);
    assert.match(await (await fetch(`${t.base}/ow`)).text(), /@개발 모드/);

    const search = await fetch(`${t.base}/search?q=${encodeURIComponent('아나장')}`, { redirect: 'manual' });
    assert.equal(search.headers.get('location'), `/ow/players/${encodeURIComponent('아나장인')}`);

    // 오버워치 화면의 수집기 메뉴는 오버워치 메뉴를 유지한다
    const owRank = await (await fetch(`${t.base}/ow`)).text();
    assert.match(owRank, /href="\/collector\?from=ow#overwatch"/);
    const owCollector = await (await fetch(`${t.base}/collector?from=ow`)).text();
    assert.match(owCollector, /class="game-ow" aria-current="true"/);
    assert.match(owCollector, /href="\/ow\/heroes"/);
    assert.match(await (await fetch(`${t.base}/collector`)).text(), /class="game-lol" aria-current="true"/);
    const owSearch = await (await fetch(`${t.base}/search?from=ow&q=없는사람`)).text();
    assert.match(owSearch, /class="game-ow" aria-current="true"/);
    const collector = await (await fetch(`${t.base}/collector`)).text();
    assert.match(collector, /오버워치 내전 기록하기/);
    assert.match(collector, /<span class="share-code">AJJZK<\/span>/);
    assert.match(collector, /TN,start/);
    const workshop = await fetch(`${t.base}/collector/overwatch-workshop.txt`);
    assert.match(await workshop.text(), /rule\("떡잎\.gg \| 경기 시작"\)/);

    const hide = await fetch(`${t.base}/matches/${id}/hide`, form({ _csrf: csrf }));
    assert.equal(hide.headers.get('location'), `/ow/matches/${id}`);
    assert.match(await (await fetch(`${t.base}/ow`)).text(), /아직 기록된 오버워치 내전이 없어요/);
    assert.match(await (await fetch(`${t.base}/ow/matches?hidden=1`)).text(), /왕의 길/);
  } finally {
    await t.close();
  }
});

test('오버워치: 5대5 / 6대6 탭과 승패 정하기', async () => {
  const t = await startApp({ UPLOAD_KEY: 'k' });
  const send = async (log) =>
    (await fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ log }) })).json();
  try {
    const six1 = [...OW_TEAM1, ['여섯째', 1, '자리야']];
    const six2 = [...OW_TEAM2, ['육번', 1, '시그마']];
    const a = await send(makeOwLog());
    const b = await send(makeOwLog({ team1: six1, team2: six2, score: [0, 0] }));
    assert.equal(a.status, 'created');
    assert.equal(b.status, 'created');
    const six = await (await fetch(`${t.base}/ow?f=6v6`)).text();
    assert.match(six, /여섯째/);
    assert.match(six, /aria-current="page">6대6 <small>1/);
    const five = await (await fetch(`${t.base}/ow?f=5v5`)).text();
    assert.doesNotMatch(five, /여섯째/);
    assert.match(await (await fetch(`${t.base}/ow/matches?f=6v6`)).text(), /6대6/);
    // 6대6 기록이 없는 사람의 6대6 탭
    const empty = await fetch(`${t.base}/ow/players/${encodeURIComponent('여섯째')}?f=5v5`);
    assert.match(await empty.text(), /5대5 기록이 없어요/);

    // 0 : 0 이고 목표 기록이 없으면 승패 미정 → 직접 정하기
    const page = await (await fetch(`${t.base}/ow/matches/${b.id}`)).text();
    assert.match(page, /승패를 알 수 없는 판이에요/);
    const csrf = csrfToken('dev', 'test-secret');
    const set = await fetch(`${t.base}/ow/matches/${b.id}/winner`, form({ _csrf: csrf, winner: '2' }));
    assert.equal(set.status, 303);
    const m = await t.db.getMatch(b.id);
    assert.equal(m.winner, 2);
    assert.equal(m.winnerSource, 'manual');
    assert.ok(m.players.filter((p) => p.team === 2).every((p) => p.win && !p.draw));
    assert.match(await (await fetch(`${t.base}/ow/matches/${b.id}`)).text(), /승패를 직접 정한 판이에요/);
    assert.equal((await fetch(`${t.base}/ow/matches/${b.id}/winner`, form({ _csrf: csrf, winner: '7' }))).status, 400);
    // 관리자가 무승부로 정하면 "승패 미정"이 아니라 무승부로 보이고, MVP·ACE도 붙는다
    await fetch(`${t.base}/ow/matches/${b.id}/winner`, form({ _csrf: csrf, winner: '0' }));
    const drawHtml = await (await fetch(`${t.base}/ow/matches/${b.id}`)).text();
    assert.match(drawHtml, /<h2>무승부 <small>1팀/);
    assert.doesNotMatch(drawHtml, /승패를 알 수 없는 판/);
    assert.match(drawHtml, /class="badge mvp"/);
    assert.match(drawHtml, /class="badge ace"/);
    assert.match(await (await fetch(`${t.base}/ow/matches?f=6v6`)).text(), /무승부/);
  } finally {
    await t.close();
  }
});

test('관리자: 저장된 원본으로 다시 분석 (직접 정한 승패는 유지)', async () => {
  const t = await startApp({ UPLOAD_KEY: 'k' });
  try {
    const r = await fetch(`${t.base}/api/collector/overwatch`, {
      method: 'POST',
      headers: { authorization: 'Bearer k', 'content-type': 'application/json' },
      body: JSON.stringify({ log: makeOwLog({ score: [0, 0] }) }),
    });
    const { id } = await r.json();
    const csrf = csrfToken('dev', 'test-secret');
    await fetch(`${t.base}/ow/matches/${id}/winner`, form({ _csrf: csrf, winner: '2' }));
    // 저장된 기록을 망가뜨려 놓고 다시 분석하면 원본에서 복구된다
    const broken = await t.db.getMatch(id);
    broken.players[0].hero = '망가짐';
    delete broken.players[0].pir2;
    await t.db.updateMatch(broken);
    const res = await fetch(`${t.base}/matches/${id}/reparse`, form({ _csrf: csrf }));
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/ow/matches/${id}`);
    const fixed = await t.db.getMatch(id);
    assert.notEqual(fixed.players[0].hero, '망가짐');
    assert.ok(fixed.players[0].pir2);
    assert.deepEqual([fixed.winner, fixed.winnerSource], [2, 'manual']);
    assert.equal((await fetch(`${t.base}/ow/reparse-all`, form({ _csrf: csrf }))).status, 303);
    const html = await (await fetch(`${t.base}/ow/matches/${id}`)).text();
    assert.match(html, /한타 \d+번/);
    assert.match(html, /PIR\(기여도\)이 뭔가요/);
    assert.match(html, /유효 결정타/);
  } finally {
    await t.close();
  }
});

test('랭킹(점수·승률·PIR)과 영웅 통계(판수·픽률·승률) 정렬', async () => {
  const t = await startApp({ UPLOAD_KEY: 'k', MIN_RANKED_GAMES: '1' });
  try {
    const send = (log) => fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ log }) });
    await send(makeOwLog({ score: [2, 0] }));
    await send(makeOwLog({ score: [2, 1], t0: 40 }));
    await send(makeOwLog({ score: [0, 2], t0: 50 }));
    const names = (html) => [...html.matchAll(/<tr>\s*<td class="rank[^"]*">[^<]*<\/td>\s*<td><div class="who"><span class="pn"><a href="[^"]+"><span class="nm">([^<]+)</g)].map((m) => m[1]);
    const desc = names(await (await fetch(`${t.base}/ow?sort=pir&dir=desc`)).text());
    const asc = names(await (await fetch(`${t.base}/ow?sort=pir&dir=asc`)).text());
    assert.equal(desc.length, 10);
    assert.deepEqual([...asc].sort(), [...desc].sort()); // 같은 10명, 순서만 다르다
    assert.notDeepEqual(desc, asc);
    const html = await (await fetch(`${t.base}/ow?sort=winRate&dir=asc`)).text();
    assert.match(html, /aria-sort="ascending"><a href="\?sort=winRate\.desc"/);
    // 1팀이 2승 1패, 2팀이 1승 2패 → 승률 오름차순이면 2팀 사람이 먼저
    const byWin = names(html);
    assert.ok(['윈스턴', '위도우', '솔저', '메르시', '젠야타'].includes(byWin[0]));
    // 탭(f)이 정렬 링크에 유지된다
    assert.match(await (await fetch(`${t.base}/ow?f=5v5`)).text(), /href="\?f=5v5&amp;sort=pir\.desc"/);
    const heroes = await (await fetch(`${t.base}/ow/heroes?sort=pick&dir=asc`)).text();
    assert.match(heroes, /aria-sort="ascending"><a href="\?sort=pick\.desc"/);
    // 최근 내전은 날짜별로 묶인 한 줄 목록
    const list = await (await fetch(`${t.base}/ow/matches`)).text();
    assert.match(list, /<h3 class="day">\d{4}\.\d{2}\.\d{2} \(.\)<\/h3>/);
    assert.equal((list.match(/class="mrow"/g) || []).length, 3);
  } finally {
    await t.close();
  }
});

test('정렬은 한 기준: 같은 머리글을 다시 누르면 방향만 바뀐다', async () => {
  const { parseSorts } = await import('../src/app.js');
  assert.deepEqual(parseSorts(new URL('http://x/?sort=pir&dir=asc')), [{ key: 'pir', dir: 'asc' }]);
  assert.deepEqual(parseSorts(new URL('http://x/?sort=games.desc,winRate.asc')), [{ key: 'games', dir: 'desc' }]);
  const t = await startApp({ UPLOAD_KEY: 'k' });
  try {
    await fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ log: makeOwLog() }) });
    const html = await (await fetch(`${t.base}/ow/heroes?sort=games.desc`)).text();
    assert.match(html, /aria-sort="descending"><a href="\?sort=games\.asc"[^>]*>판수/);
    assert.match(html, /<a href="\?sort=winRate\.desc"[^>]*>승률/);
    assert.doesNotMatch(html, /정렬 초기화|sort-no|종합/);
  } finally {
    await t.close();
  }
});


test('디스코드 서버 여러 개: 어느 한 서버 멤버면 로그인, 결과는 등록된 채널 모두에', async () => {
  const calls = [];
  const fetchMock = async (url, init = {}) => {
    const u = String(url);
    calls.push(u);
    if (u.endsWith('/oauth2/token')) return Response.json({ access_token: 'at' });
    if (u.endsWith('/users/@me')) return Response.json({ id: '888', username: 'other', global_name: '옆서버사람', avatar: null });
    if (u.includes('/guilds/111/member')) return Response.json({ code: 10004 }, { status: 404 }); // 첫 서버는 아님
    if (u.includes('/guilds/222/member')) return Response.json({ nick: '옆서버닉' }); // 두 번째 서버 멤버
    if (u.startsWith('https://discord.test/hook')) return new Response(null, { status: 204 });
    throw new Error(`unexpected ${u}`);
  };
  const t = await startApp(
    { DISCORD_CLIENT_ID: 'cid', DISCORD_CLIENT_SECRET: 's', DISCORD_GUILD_ID: '111, 222', DISCORD_WEBHOOK_URL: 'https://discord.test/hook1,https://discord.test/hook2', UPLOAD_KEY: 'k' },
    { fetch: fetchMock },
  );
  try {
    const start = await fetch(`${t.base}/auth/discord`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const cookie = start.headers.getSetCookie()[0].split(';')[0];
    const cb = await fetch(`${t.base}/auth/callback?code=c&state=${state}`, { headers: { cookie }, redirect: 'manual' });
    assert.equal(cb.status, 303);
    assert.ok(cb.headers.getSetCookie().some((c) => c.startsWith('tn_session=') && !c.startsWith('tn_session=;')));
    await fetch(`${t.base}/api/collector/overwatch`, { method: 'POST', headers: { authorization: 'Bearer k', 'content-type': 'application/json' }, body: JSON.stringify({ log: makeOwLog() }) });
    await t.app.drain();
    assert.ok(calls.includes('https://discord.test/hook1'));
    assert.ok(calls.includes('https://discord.test/hook2'));
  } finally {
    await t.close();
  }
});
