// 경기 멘트(명장면·흑역사)와 플레이어 한 줄 소개.
// 숫자는 그대로 보여주고 뒤에 가벼운 한마디를 붙인다. 같은 판·같은 사람이면 새로고침해도 같은 멘트가 나오고,
// 판이나 사람이 바뀌면 여러 멘트 중에서 다르게 고른다.
import { PART_NAMES } from './ow-pir.js';

export function hashOf(str) {
  let h = 2166136261;
  for (const c of String(str)) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const pick = (list, seed) => (Array.isArray(list) ? list[hashOf(seed) % list.length] : list);

/** 받침에 맞는 조사: josa('탑', '을/를') → '탑을', josa('미드', '이/가') → '미드가' */
export function josa(word, pair) {
  const w = String(word);
  const [withFinal, withoutFinal] = pair.split('/');
  const ch = w.charCodeAt(w.length - 1);
  if (!(ch >= 0xac00 && ch <= 0xd7a3)) return w + withoutFinal;
  const jong = (ch - 0xac00) % 28;
  if (pair === '으로/로') return w + (jong === 0 || jong === 8 ? '로' : '으로');
  return w + (jong ? withFinal : withoutFinal);
}

const n = (x) => Math.round(x || 0).toLocaleString('ko-KR');

function topBy(list, fn, min = 1) {
  let best = null;
  for (const p of list) if (fn(p) >= min && (!best || fn(p) > fn(best))) best = p;
  return best;
}

function lowBy(list, fn) {
  let low = null;
  for (const p of list) if (!low || fn(p) < fn(low)) low = p;
  return low;
}

function collector(matchId, idOf) {
  const cands = [];
  /** stat은 숫자 부분(함수), flavors는 뒤에 붙는 한마디 후보 */
  const add = (kind, prio, icon, who, id, stat, flavors) => {
    if (!who) return;
    const flavor = flavors?.length ? pick(flavors, `${matchId}|${idOf(who)}|${id}`) : '';
    const s = stat(who);
    cands.push({ kind, prio, icon, who, id, text: flavor ? `${s} · ${flavor}` : s });
  };
  return { cands, add };
}

/** 눈에 띄는 것부터 명장면 4줄, 흑역사 3줄. 한 사람은 최대 2줄, 흑역사는 한 사람에 1줄까지만. */
function finalize(cands, idOf, { good = 4, bad = 3, perPerson = 2 } = {}) {
  const used = new Map();
  const roasted = new Set();
  const out = { good: [], bad: [] };
  for (const c of [...cands].sort((a, b) => b.prio - a.prio)) {
    const id = idOf(c.who);
    if ((used.get(id) || 0) >= perPerson) continue;
    if (c.kind === 'bad' && roasted.has(id)) continue;
    if (out[c.kind].length >= (c.kind === 'good' ? good : bad)) continue;
    out[c.kind].push(c);
    used.set(id, (used.get(id) || 0) + 1);
    if (c.kind === 'bad') roasted.add(id);
  }
  return [...out.good, ...out.bad];
}

const BUS = ['버스 탑승 감사합니다', '승리는 팀이 했습니다', '무임승차 성공', '기사님께 박수를'];
const TOP_DAMAGE = ['오늘의 화력 담당', '딜 계량기 과열', '상대 힐러 퇴근 희망', '피해량으로 대화하는 타입'];
const LOSER_CARRY = ['고군분투', '혼자 다른 게임', '억울한 패배'];

/** 오버워치 한 판의 명장면과 흑역사 */
export function owHighlights(m) {
  const ps = m.players;
  const idOf = (p) => p.key;
  const { cands, add } = collector(m.id, idOf);
  const fun = (k) => (p) => p.fun?.[k] || 0;
  const fight = (k) => (p) => p.pir2?.[k] || 0;
  const winners = m.winner ? ps.filter((p) => p.team === m.winner) : [];
  const losers = m.winner ? ps.filter((p) => p.team !== m.winner) : [];

  // --- 명장면 ---
  const lTop = topBy(losers, (p) => p.damage);
  const wTop = topBy(winners, (p) => p.damage);
  if (lTop && wTop && lTop.damage >= wTop.damage) add('good', 11, '🥲', lTop, 'loser-carry', (p) => `진 팀인데 피해량 1위 · ${n(p.damage)}`, LOSER_CARRY);
  else add('good', 10, '🔥', topBy(ps, (p) => p.damage), 'dmg', (p) => `피해량 1위 · ${n(p.damage)}`, TOP_DAMAGE);
  add('good', 10, '💚', topBy(ps, (p) => p.healing), 'heal', (p) => `치유량 1위 · ${n(p.healing)}`, ['팀의 생명줄', '힐 자판기 24시 영업', '숨은 공로자', '치유로 멱살 캐리']);
  add('good', 8, '🛡️', topBy(ps, (p) => p.blocked || 0, 3000), 'block', (p) => `막은 피해 1위 · ${n(p.blocked)}`, ['인간 방패', '앞에서 다 받아냄', '방벽 장인']);
  const deathless = m.duration >= 240 ? topBy(ps.filter((p) => p.deaths === 0), (p) => p.elims + p.assists + 1) : null;
  add('good', 18, '😎', deathless, 'nodeath', (p) => `데스 0 · 처치 ${p.elims}`, ['불사신', '리스폰 대기실 미방문', '한 번도 안 눕고 끝']);
  add('good', 14, '🎯', topBy(ps.filter((p) => p.deaths >= 1 && p.deaths <= 3), (p) => p.elims, 15), 'efficient', (p) => `처치 ${p.elims} · 데스 ${p.deaths}`, ['살아서 다 잡는 타입', '효율 그 자체', '깔끔한 손놀림']);
  add('good', 12, '🐺', topBy(ps, (p) => p.solo || 0, 3), 'solo', (p) => `단독 처치 ${p.solo}번`, ['혼자서도 잘해요', '외로운 늑대', '각 보이면 끝']);
  add('good', 12, '🤺', topBy(ps, fight('duels'), 3), 'duel', (p) => `1대1 승리 ${p.pir2.duels}번`, ['결투 장인', '맞다이 전문', '정면 승부의 달인']);
  add('good', 13, '⚔️', topBy(ps, fight('firstKills'), 2), 'opener', (p) => `한타 첫 킬 ${p.pir2.firstKills}번`, ['포문 담당', '한타 시작 버튼', '개시의 신']);
  add('good', 14, '🔄', topBy(ps, fight('clutchKills'), 2), 'clutch', (p) => `열세에서 킬 ${p.pir2.clutchKills}번`, ['역전의 명수', '불리할수록 강해짐', '멘탈 강철']);
  add('good', 15, '⚡', topBy(ps, fun('ultKills'), 3), 'ultkills', (p) => `궁으로 ${p.fun.ultKills}명 처치`, ['궁 값 제대로 함', '궁극기 맛집', '한 방에 정리']);
  add('good', 16, '🛌', topBy(ps, fun('sleeps'), 2), 'sleep', (p) => `수면총으로 ${p.fun.sleeps}명 재움`, ['마취과 전문의', '자장가 무료 배포', '꿀잠 보장']);
  add('good', 16, '😇', topBy(ps, fun('rez'), 2), 'rez', (p) => `부활 ${p.fun.rez}번`, ['사망 진단 번복', '기적의 의사', '천사 강림']);
  add('good', 17, '👋', topBy(ps, fun('envKills'), 1), 'boop', (p) => `맵 밖으로 ${p.fun.envKills}명 배웅`, ['안녕히 가세요', '친절한 출구 안내', '중력의 도움']);
  add('good', 15, '👊', topBy(ps, fun('meleeKills'), 2), 'melee', (p) => `근접 공격으로 ${p.fun.meleeKills}명 마무리`, ['주먹이 답이다', '총보다 주먹', '평타 장인']);
  const medic = topBy(
    ps.filter((p) => p.role === 'SUPPORT' && p.damage >= 5000 && p.damage >= Math.min(...ps.filter((q) => q.team === p.team && q.role === 'DAMAGE').map((q) => q.damage))),
    (p) => p.damage,
  );
  add('good', 12, '💉', medic, 'medic', (p) => `지원가인데 피해량 ${n(p.damage)}`, ['배틀 메딕', '힐은 거들 뿐', '공격형 힐러']);
  const elimTop = topBy(ps, (p) => p.elims, 10);
  if (elimTop?.role === 'TANK') add('good', 12, '🦏', elimTop, 'tank-elims', (p) => `탱커인데 처치 1위 · ${p.elims}`, ['딜탱 그 자체', '앞에서 다 부숨', '탱커의 탈을 쓴 딜러']);

  // --- 흑역사 ---
  let bus = null;
  if (winners.length) {
    const avgDeaths = winners.reduce((a, p) => a + p.deaths, 0) / winners.length;
    bus = topBy(winners, (p) => p.deaths, 6);
    if (bus && bus.deaths < avgDeaths * 1.5) bus = null;
    add('bad', 20, '🚌', bus, 'bus', (p) => `이긴 팀 최다 데스 ${p.deaths}`, BUS);
  }
  const most = topBy(ps, (p) => p.deaths, 10);
  if (most !== bus) add('bad', 12, '⚰️', most, 'deaths', (p) => `데스 ${p.deaths}`, ['리스폰 장소 단골', '부활 대기실 VIP', '상대 궁 충전기', '적 팀 궁극기 후원자']);
  add('bad', 14, '💥', topBy(ps, fun('ultDeaths'), 1), 'ultdeath', (p) => `궁 쓰고 3초 안에 사망 ${p.fun.ultDeaths}번`, ['궁 쓰고 퇴근', '화려하게 산화', '불꽃처럼 살다 감']);
  add('bad', 16, '🕳️', topBy(ps, fun('envDeaths'), 1), 'fall', (p) => `낙사 ${p.fun.envDeaths}번`, ['중력 체험', '땅이 꺼졌어요', '맵 밖 구경 다녀옴']);
  add('bad', 13, '😴', topBy(ps, fun('slept'), 3), 'slept', (p) => `${p.fun.slept}번 잠듦`, ['꿀잠 주의보', '많이 피곤하셨나 봐요', '수면 부족 해소']);
  add('bad', 10, '🧹', topBy(ps, fight('decidedKills'), 4), 'sweep', (p) => `이미 끝난 한타에서 킬 줍기 ${p.pir2.decidedKills}번`, ['설거지 담당', '줍줍 장인', '청소부 출동']);
  add('bad', 13, '🚶', topBy(ps, fight('picks'), 2), 'picked', (p) => `한타도 아닌데 혼자 잡힘 ${p.pir2.picks}번`, ['산책 중 실종', '혼자 어딜 가세요', '단독 행동 주의']);
  add('bad', 12, '🎬', topBy(ps, fight('firstDeaths'), 3), 'firstdeath', (p) => `한타 첫 데스 ${p.pir2.firstDeaths}번`, ['한타 시작 신호탄', '선발대의 숙명', '개시는 개시인데 우리 쪽']);
  add('bad', 11, '🏃', topBy(ps, fight('afterWinDeaths'), 2), 'chase', (p) => `이긴 한타에서 쫓아가다 사망 ${p.pir2.afterWinDeaths}번`, ['과유불급', '추격은 적당히', '끝까지 가면 위험해요']);
  // 궁 기록이 제대로 남은 판에서만 (예전 로그는 궁 숫자가 비어 있을 수 있다)
  if (m.duration >= 480 && ps.filter((p) => p.ults > 0).length >= ps.length / 2) {
    add('bad', 9, '🔋', ps.find((p) => !p.ults), 'noult', () => '궁 0번', ['궁은 아껴서 집에 가져감', '궁극기 저축왕', '궁 버튼 고장 의심']);
  }
  const dps = ps.filter((p) => p.role === 'DAMAGE');
  if (m.duration >= 300 && dps.length >= 3) {
    const avg = dps.reduce((a, p) => a + p.damage, 0) / dps.length;
    const low = lowBy(dps, (p) => p.damage);
    if (low && low.damage < avg * 0.6) add('bad', 10, '🕊️', low, 'pacifist', (p) => `딜러인데 피해량 ${n(p.damage)}`, ['평화주의자', '딜은 마음으로', '비폭력 노선']);
  }
  if (m.duration >= 300) add('bad', 15, '🍃', ps.find((p) => p.elims === 0), 'zero', () => '처치 0', ['청정 구역', '살생은 하지 않습니다', '평화의 상징']);

  return finalize(cands, idOf);
}

/** 롤 한 판의 명장면과 흑역사 */
export function lolHighlights(m) {
  const ps = m.players;
  const idOf = (p) => p.puuid;
  const { cands, add } = collector(m.id, idOf);
  const mins = Math.max(1, m.duration / 60);
  const teamKills = {};
  for (const p of ps) teamKills[p.teamId] = (teamKills[p.teamId] || 0) + p.kills;
  const kp = (p) => (teamKills[p.teamId] ? Math.min(1, (p.kills + p.assists) / teamKills[p.teamId]) : 0);
  const mk = (i) => (p) => p.multikills?.[i] || 0;
  const times = (c) => (c > 1 ? ` ${c}번` : '');
  const winners = ps.filter((p) => p.win);
  const losers = ps.filter((p) => !p.win);

  // --- 명장면 ---
  add('good', 30, '🖐️', topBy(ps, mk(3), 1), 'penta', (p) => `펜타킬${times(p.multikills[3])}!`, ['오늘 밥은 이 사람이 삽니다', '하이라이트 확정', '역사에 남을 장면']);
  add('good', 20, '🔥', topBy(ps.filter((p) => !mk(3)(p)), mk(2), 1), 'quadra', (p) => `쿼드라킬${times(p.multikills[2])}`, ['펜타까지 한 끗', '마지막 한 명이 도망감', '아쉬운 한 명']);
  add('good', 8, '💫', topBy(ps.filter((p) => !mk(3)(p) && !mk(2)(p)), mk(1), 1), 'triple', (p) => `트리플킬${times(p.multikills[1])}`, ['손이 풀렸다', '연쇄 처치', '셋까지는 기본']);
  const lTop = topBy(losers, (p) => p.damage);
  const wTop = topBy(winners, (p) => p.damage);
  if (lTop && wTop && lTop.damage >= wTop.damage) add('good', 11, '🥲', lTop, 'loser-carry', (p) => `진 팀인데 피해량 1위 · ${n(p.damage)}`, LOSER_CARRY);
  else add('good', 10, '🗡️', topBy(ps, (p) => p.damage), 'dmg', (p) => `피해량 1위 · ${n(p.damage)}`, ['오늘의 화력 담당', '딜 계량기 과열', '스킬마다 아픔', '챔피언 딜 1등']);
  add('good', 18, '😎', topBy(ps.filter((p) => p.deaths === 0), (p) => p.kills + p.assists, 8), 'perfect', (p) => `데스 0 · ${p.kills}/0/${p.assists}`, ['무결점', '상대가 손도 못 댐', '노데스 클리어']);
  add('good', 9, '🌾', topBy(ps.filter((p) => p.position !== 'UTILITY'), (p) => p.cs / mins, 8.5), 'cs', (p) => `분당 CS ${(p.cs / mins).toFixed(1)}`, ['농사의 신', '파밍 기계', 'CS는 거짓말을 안 해요']);
  add('good', 9, '👁️', topBy(ps, (p) => p.vision / mins, 1.8), 'vision', (p) => `시야 점수 ${p.vision}`, ['맵이 훤히 보여요', '와드 장인', '시야의 지배자']);
  add('good', 11, '🤝', topBy(ps.filter((p) => teamKills[p.teamId] >= 10), kp, 0.75), 'kp', (p) => `킬 관여 ${Math.round(kp(p) * 100)}%`, ['모든 싸움에 출석', '한타 개근상', '어디에나 있음']);
  add('good', 7, '🧱', topBy(ps, (p) => p.damageTaken || 0, 35000), 'tank', (p) => `받은 피해 ${n(p.damageTaken)}`, ['다 맞아줌', '앞라인의 품격', '샌드백 아니고 탱커']);
  add('good', 6, '🕯️', topBy(ps, (p) => p.controlWards || 0, 4), 'pink', (p) => `제어 와드 ${p.controlWards}개`, ['시야에 진심', '와드 큰손', '골드보다 시야']);
  const supKill = ps.find((p) => p.position === 'UTILITY' && p.kills >= 7 && p.kills === Math.max(...ps.filter((q) => q.teamId === p.teamId).map((q) => q.kills)));
  add('good', 14, '🦹', supKill, 'supkills', (p) => `서포터인데 팀 내 킬 1위 · ${p.kills}킬`, ['원딜은 울고 있습니다', '킬 흡수 서포터', '서폿 이름표 압수']);

  // --- 흑역사 ---
  let bus = null;
  if (winners.length && losers.length) {
    const avgDeaths = winners.reduce((a, p) => a + p.deaths, 0) / winners.length;
    bus = topBy(winners, (p) => p.deaths, 7);
    if (bus && bus.deaths < avgDeaths * 1.5) bus = null;
    add('bad', 20, '🚌', bus, 'bus', (p) => `이긴 팀 최다 데스 ${p.deaths}`, BUS);
  }
  const most = topBy(ps, (p) => p.deaths, 10);
  if (most !== bus) add('bad', 12, '⚰️', most, 'deaths', (p) => `데스 ${p.deaths}`, ['상대 팀 골드 후원자', '회색 화면 감상', '부활 대기 단골', '현상금 제공자']);
  if (m.duration >= 1200) {
    const blind = lowBy(ps, (p) => p.vision / mins);
    if (blind && blind.vision / mins <= 0.4) add('bad', 9, '🙈', blind, 'blind', (p) => `시야 점수 ${p.vision}`, ['와드는 사치', '어둠 속의 플레이', '맵은 마음으로 봄']);
    const low = lowBy(ps, (p) => p.damage);
    if (low?.position === 'BOTTOM') add('bad', 12, '🕊️', low, 'adc-low', (p) => `원딜인데 피해량 꼴찌 · ${n(p.damage)}`, ['평화주의 원딜', '딜은 마음으로', '비폭력 노선']);
    add('bad', 13, '🍃', ps.find((p) => p.kills === 0 && p.assists <= 2 && p.position !== 'UTILITY'), 'quiet', (p) => `${p.kills}/${p.deaths}/${p.assists}`, ['조용한 하루', '존재감 절약 모드', '오늘은 관전 모드']);
  }
  const loner = lowBy(ps.filter((p) => teamKills[p.teamId] >= 15), kp);
  if (loner && kp(loner) <= 0.25) add('bad', 11, '🏝️', loner, 'loner', (p) => `킬 관여 ${Math.round(kp(p) * 100)}%`, ['따로 노는 중', '평화로운 라인전', '한타 결석']);

  return finalize(cands, idOf);
}

/** 디스코드에는 명장면 2줄 + 흑역사 2줄만 */
export function forDiscord(highlights) {
  return [...highlights.filter((h) => h.kind === 'good').slice(0, 2), ...highlights.filter((h) => h.kind === 'bad').slice(0, 2)];
}

// ---------------------------------------------------------------------------
// 플레이어 한 줄 소개
// 특징(trait)마다 얼마나 두드러지는지(score), 좋은 쪽인지(pol: 1 / -1 / 0), 문장 몇 가지를 정해 두고
// 가장 두드러진 특징으로 첫 문장을, 성격이 다른 두 번째 특징이 있으면 짧은 문장을 하나 더 붙인다.
//   main: 첫 문장 뒷부분 / contrast: "주로 탱커를 맡지만," 처럼 역할과 대비될 때 / sub: "다만·그래도" 뒤 / also: "~도" 문장
// ---------------------------------------------------------------------------

const ROLE_NOUN = { TANK: '탱커', DAMAGE: '딜러', SUPPORT: '지원가' };
const LOL_POS_NOUN = { TOP: '탑', JUNGLE: '정글', MIDDLE: '미드', BOTTOM: '원딜', UTILITY: '서포터' };
const BALANCED = [
  '특별히 모난 곳 없이 고른 기록을 보여주는 균형형 플레이어입니다.',
  '어느 한쪽에 치우치지 않고 고르게 제 몫을 해냅니다.',
  '튀는 기록 없이 묵묵히 제 역할을 해내는 스타일입니다.',
];
const PENDING = '아직 기록이 많지 않아 플레이 스타일을 파악하는 중입니다.';

function roleOpener(noun, seed) {
  const forms = [
    [`주로 ${josa(noun, '을/를')} 맡으며,`, `주로 ${josa(noun, '을/를')} 맡지만,`],
    [`${josa(noun, '이/가')} 주 포지션이며,`, `${josa(noun, '이/가')} 주 포지션이지만,`],
    [`${josa(noun, '을/를')} 주로 플레이하며,`, `${josa(noun, '을/를')} 주로 플레이하지만,`],
  ];
  const [plain, contrast] = pick(forms, `${seed}|opener`);
  return { plain, contrast, isRole: true };
}

function compose(seed, opener, traits) {
  const sorted = traits.filter((t) => t && t.score > 0).sort((a, b) => b.score - a.score);
  const first = sorted[0];
  if (!first) return { text: `${opener.plain} ${pick(BALANCED, `${seed}|balanced`)}`, evidence: [], indexed: false };
  const second = sorted.find((t) => t !== first && t.group !== first.group && t.score >= 0.12);
  const useContrast = Boolean(first.contrast && opener.isRole);
  let text = `${useContrast ? opener.contrast : opener.plain} ${pick(useContrast ? first.contrast : first.main, `${seed}|${first.id}`)}`;
  if (second) {
    const flip = first.pol * second.pol < 0;
    text += ` ${flip ? (first.pol > 0 ? '다만 ' : '그래도 ') + second.sub : second.also}`;
  }
  const chosen = [first, second].filter(Boolean);
  return { text, evidence: chosen.map((t) => t.ev).filter(Boolean), indexed: chosen.some((t) => t.indexed) };
}

/** 롤·오버워치 공통: MVP, 승률, 기복, 연승/연패 */
function metaTraits(s) {
  const t = [];
  if (s.games >= 6 && s.mvp / s.games >= 0.3) {
    t.push({ id: 'mvp', group: 'mvp', pol: 1, score: 0.25 + Math.min(0.2, s.mvp / s.games - 0.3), main: ['MVP를 자주 가져가는 에이스형 플레이어입니다.', '이긴 판에서 MVP를 도맡는 해결사입니다.'], sub: 'MVP는 자주 가져가는 편입니다.', also: 'MVP도 자주 가져갑니다.', ev: `MVP ${s.mvp}번 / ${s.games}판` });
  }
  if (s.games >= 8 && s.winRate >= 62) {
    t.push({ id: 'win', group: 'win', pol: 1, score: 0.22 + (s.winRate - 62) / 100, main: ['함께하면 이기는 경우가 많은, 승리를 부르는 플레이어입니다.', '이기는 법을 아는 듯한 높은 승률이 돋보입니다.', '팀의 승리와 유독 인연이 깊은 편입니다.'], sub: '승률만큼은 확실히 높습니다.', also: '승률도 높은 편입니다.', ev: `승률 ${s.winRate}%` });
  }
  if (s.games >= 8 && s.winRate <= 38) {
    t.push({ id: 'lose', group: 'win', pol: -1, score: 0.18 + (38 - s.winRate) / 100, main: ['아직은 승운이 따르지 않는 편입니다.', '기록에 비해 승리와는 아직 인연이 적은 편입니다.'], sub: '승운은 아직 따르지 않는 편입니다.', also: '승운도 아직 따르지 않는 편입니다.', ev: `승률 ${s.winRate}%` });
  }
  const pirs = s.history.map((h) => h.pir).filter(Number.isFinite);
  if (pirs.length >= 6) {
    const mean = pirs.reduce((a, b) => a + b, 0) / pirs.length;
    const std = Math.sqrt(pirs.reduce((a, b) => a + (b - mean) ** 2, 0) / pirs.length);
    if (std <= 15) t.push({ id: 'steady', group: 'steady', pol: 1, score: 0.16, main: ['기복 없이 꾸준한 활약을 보여주는 안정형입니다.', '판마다 비슷한 몫을 해내는 믿음직한 스타일입니다.'], sub: '기복 없이 꾸준한 편입니다.', also: '기복도 적은 편입니다.', ev: `PIR 기복 ${Math.round(std)}` });
    if (std >= 40) t.push({ id: 'swing', group: 'steady', pol: 0, score: 0.16, main: ['잘 풀리는 날과 아닌 날의 차이가 큰 편입니다.'], sub: '판마다 기복이 있는 편입니다.', also: '판마다 기복은 다소 있는 편입니다.', ev: `PIR 기복 ${Math.round(std)}` });
  }
  if (s.streak >= 4) t.push({ id: 'hot', group: 'streak', pol: 1, score: 0.2, main: [`최근 ${s.streak}연승으로 기세가 매섭습니다.`, `최근 ${s.streak}연승을 달리며 물이 오른 모습입니다.`], sub: `최근 ${s.streak}연승으로 기세는 좋습니다.`, also: `최근 ${s.streak}연승으로 기세도 좋습니다.`, ev: `${s.streak}연승 중` });
  if (s.streak <= -4) t.push({ id: 'cold', group: 'streak', pol: -1, score: 0.16, main: [`최근 ${-s.streak}연패로 잠시 주춤하고 있습니다.`], sub: `최근 ${-s.streak}연패로 잠시 주춤하고 있습니다.`, also: `최근 ${-s.streak}연패로 잠시 주춤하고 있습니다.`, ev: `${-s.streak}연패 중` });
  return t;
}

/** 오버워치 플레이어 한 줄 소개. { text, evidence: [], indexed } */
export function owPlayerBlurb(s, stats = {}) {
  const seed = s.key;
  if (s.games < 3) return { text: PENDING, evidence: [], pending: true };
  const role = s.mainRole;
  const heroes = [...s.heroes.values()].filter((h) => h.games > 0).sort((a, b) => b.games - a.games);
  const roleRows = [...s.roles.values()].sort((a, b) => b.games - a.games);
  const top = heroes[0];
  let opener;
  if (top && s.games >= 5 && top.games / s.games >= 0.6) opener = { plain: `${top.hero} 한 우물만 파는 장인으로,`, hero: top.hero };
  else if (s.games >= 6 && roleRows.length >= 2 && roleRows[0].games / s.games < 0.5) opener = { plain: '역할을 가리지 않고 빈자리를 채우며,' };
  else if (s.games >= 6 && heroes.length >= 7 && top.games / s.games < 0.3) opener = { plain: '다양한 영웅을 두루 다루며,' };
  else if (ROLE_NOUN[role]) opener = roleOpener(ROLE_NOUN[role], seed);
  else opener = { plain: '여러 영웅을 오가며,' };

  const t = [...metaTraits(s)];
  const push = (x) => t.push(x);
  const P = s.partsGames >= 3 ? s.avgParts : null;
  if (P) {
    const score = (v) => Math.abs(v - 100) / 100;
    const ev = (k) => `${PART_NAMES[k]} 지수 ${P[k]}`;
    if (P.survival <= 90) {
      push({
        id: 'surv-low', group: 'survival', pol: -1, score: score(P.survival), ev: ev('survival'), indexed: true,
        main: ['과감한 플레이를 즐기는 만큼 쓰러지는 일도 잦은 편입니다.', '몸을 사리지 않는 공격적인 성향이라 데스가 많은 편입니다.'],
        contrast: role === 'TANK'
          ? ['생존보다 진입을 앞세우는 편이라 쓰러지는 일이 잦습니다.', '몸을 사리지 않고 먼저 뛰어드는 편이라 다소 무리하는 경향이 있습니다.']
          : role === 'SUPPORT'
            ? ['앞으로 나서는 일이 많아 먼저 쓰러지는 경우가 잦습니다.', '뒤에서 받쳐주기보다 앞에 서는 편이라 데스가 많습니다.']
            : null,
        sub: '생존보다 과감함이 앞서는 편입니다.', also: '쓰러지는 일도 잦은 편입니다.',
      });
    }
    if (P.survival >= 112) {
      push({
        id: 'surv-high', group: 'survival', pol: 1, score: score(P.survival), ev: ev('survival'), indexed: true,
        main: role === 'TANK'
          ? ['끝까지 버티며 전선을 지키는 듬직한 스타일입니다.', '좀처럼 쓰러지지 않고 앞라인을 지켜냅니다.']
          : role === 'SUPPORT'
            ? ['좀처럼 잡히지 않아 팀의 회복이 끊기지 않습니다.', '위험한 순간을 잘 피하는 노련한 운영이 돋보입니다.']
            : ['쉽게 쓰러지지 않는 안정적인 운영이 강점입니다.', '무리하지 않고 살아남는 안정감이 돋보입니다.'],
        sub: '좀처럼 쓰러지지 않는 생존력은 확실한 강점입니다.', also: '생존력도 뛰어난 편입니다.',
      });
    }
    if (P.kills >= 113) {
      push({
        id: 'kills-high', group: 'kill', pol: 1, score: score(P.kills), ev: ev('kills'), indexed: true,
        main: ['결정적인 순간에 킬을 마무리하는 결정력이 돋보입니다.', '중요한 킬을 확실하게 챙기는 해결사 타입입니다.'],
        contrast: role === 'SUPPORT' ? ['킬 결정력까지 갖춘 공격형 지원가입니다.'] : role === 'TANK' ? ['킬 결정력까지 갖춘 공격형 탱커입니다.'] : null,
        sub: '킬 마무리 능력은 수준급입니다.', also: '킬 마무리 능력도 수준급입니다.',
      });
    }
    if (role === 'DAMAGE' && P.kills <= 86) {
      push({ id: 'kills-low', group: 'kill', pol: -1, score: score(P.kills), ev: ev('kills'), indexed: true, main: ['킬 결정력은 아직 아쉬운 편입니다.'], sub: '킬 결정력은 조금 아쉬운 편입니다.', also: '킬 결정력도 조금 아쉬운 편입니다.' });
    }
    if (P.initiation >= 116) {
      push({
        id: 'init-high', group: 'init', pol: 1, score: score(P.initiation), ev: ev('initiation'), indexed: true,
        main: role === 'TANK' ? ['한타를 여는 진입 타이밍이 좋은 편입니다.', '싸움의 시작을 책임지는 돌격대장 스타일입니다.'] : ['한타의 포문을 여는 개시 능력이 돋보입니다.', '싸움의 첫 단추를 잘 끼우는 편입니다.'],
        sub: '한타 개시 능력은 확실히 돋보입니다.', also: '한타 개시도 곧잘 맡습니다.',
      });
    }
    if (P.damage >= 113) {
      push({
        id: 'dmg-high', group: 'damage', pol: 1, score: score(P.damage), ev: ev('damage'), indexed: true,
        main: ['꾸준한 화력으로 상대를 압박하는 스타일입니다.', '피해량으로 존재감을 증명하는 화력형입니다.'],
        contrast: role === 'SUPPORT' ? ['공격에도 적극적으로 가담하는 배틀 메딕 성향입니다.'] : role === 'TANK' ? ['버티기보다 적극적으로 딜을 넣는 공격형 탱커입니다.'] : null,
        sub: '화력만큼은 확실합니다.', also: '화력도 상당한 편입니다.',
      });
    }
    if (role === 'DAMAGE' && P.damage <= 86) {
      push({ id: 'dmg-low', group: 'damage', pol: -1, score: score(P.damage), ev: ev('damage'), indexed: true, main: ['화력 면에서는 아직 보완할 여지가 있습니다.'], sub: '화력은 조금 더 끌어올릴 여지가 있습니다.', also: '화력도 조금 아쉬운 편입니다.' });
    }
    if (role === 'SUPPORT' && P.healing >= 111) {
      push({ id: 'heal-high', group: 'heal', pol: 1, score: score(P.healing), ev: ev('healing'), indexed: true, main: ['꾸준한 치유로 팀을 받쳐주는 든든한 스타일입니다.', '치유량으로 팀을 지탱하는 버팀목입니다.'], sub: '치유만큼은 꾸준히 챙깁니다.', also: '치유량도 꾸준히 챙깁니다.' });
    }
    if (role === 'SUPPORT' && P.healing <= 86) {
      push({ id: 'heal-low', group: 'heal', pol: 0, score: score(P.healing), ev: ev('healing'), indexed: true, main: ['치유보다는 다른 방식으로 팀에 기여하는 편입니다.'], sub: '치유량은 다소 적은 편입니다.', also: '치유량은 다소 적은 편입니다.' });
    }
    if (P.special >= 120) {
      const [main, sub, also] =
        role === 'TANK'
          ? ['막고 버티는 능력이 탁월해 팀의 방패 역할을 톡톡히 합니다.', '막고 버티는 능력은 탁월합니다.', '막고 버티는 능력도 탁월합니다.']
          : role === 'SUPPORT'
            ? ['아군을 지켜내는 플레이에 능합니다.', '아군을 지켜내는 플레이는 확실합니다.', '아군을 지켜내는 플레이도 능숙합니다.']
            : ['1대1 싸움과 단독 처치에 강한 스타일입니다.', '1대1 싸움만큼은 강합니다.', '1대1 싸움에도 강합니다.'];
      push({ id: 'special', group: 'special', pol: 1, score: score(P.special) * 0.8, ev: ev('special'), indexed: true, main: [main], sub, also });
    }
    if (P.ult >= 113) {
      push({ id: 'ult-high', group: 'ult', pol: 1, score: score(P.ult), ev: ev('ult'), indexed: true, main: ['궁극기 타이밍이 좋아 한타 흐름을 바꾸는 데 능합니다.', '궁극기 한 방으로 판을 뒤집는 데 일가견이 있습니다.'], sub: '궁극기 활용만큼은 확실합니다.', also: '궁극기 활용도 돋보입니다.' });
    }
    if (P.ult <= 86) {
      push({ id: 'ult-low', group: 'ult', pol: -1, score: score(P.ult), ev: ev('ult'), indexed: true, main: ['궁극기 활용은 아직 아쉬운 편입니다.'], sub: '궁극기 타이밍은 조금 아쉬운 편입니다.', also: '궁극기 타이밍도 조금 아쉬운 편입니다.' });
    }
  }

  // 한타 기록 (서버 전체 한 판 평균과 비교)
  if (s.fightGames >= 3) {
    const base = stats.baseline || {};
    const per = (k) => s.fight[k] / s.fightGames;
    const ratio = (k) => (base[k] ? per(k) / base[k] : 0);
    const sc = (k, th) => 0.2 + Math.min(0.2, (ratio(k) - th) * 0.1);
    const ev = (label, k) => `한 판 평균 ${label} ${per(k).toFixed(1)}번`;
    if (per('picks') >= 0.8 && ratio('picks') >= 1.8) push({ id: 'picks', group: 'survival', pol: -1, score: sc('picks', 1.8), ev: ev('혼자 잡힘', 'picks'), main: ['혼자 앞서 나가다 잡히는 일이 잦은 편입니다.'], sub: '혼자 잡히는 일이 잦은 편입니다.', also: '혼자 잡히는 일도 잦은 편입니다.' });
    if (per('firstDeaths') >= 1 && ratio('firstDeaths') >= 1.6) push({ id: 'first-death', group: 'survival', pol: -1, score: sc('firstDeaths', 1.6), ev: ev('한타 첫 데스', 'firstDeaths'), main: ['한타가 시작되면 가장 먼저 표적이 되는 일이 많습니다.'], sub: '한타 첫 데스가 잦은 편입니다.', also: '한타 첫 데스도 잦은 편입니다.' });
    if (per('clutchKills') >= 1 && ratio('clutchKills') >= 1.6) push({ id: 'clutch', group: 'kill', pol: 1, score: sc('clutchKills', 1.6), ev: ev('열세에서 킬', 'clutchKills'), main: ['불리한 상황에서도 킬을 따내는 역전형 플레이어입니다.', '밀리는 한타에서 오히려 빛나는 타입입니다.'], sub: '불리할 때 더 강해지는 면모가 있습니다.', also: '불리한 한타에서도 강한 편입니다.' });
    if (per('firstKills') >= 1 && ratio('firstKills') >= 1.6) push({ id: 'first-kill', group: 'init', pol: 1, score: sc('firstKills', 1.6), ev: ev('한타 첫 킬', 'firstKills'), main: ['한타의 첫 킬을 책임지는 선봉장 스타일입니다.'], sub: '한타 첫 킬을 자주 가져갑니다.', also: '한타 첫 킬도 자주 가져갑니다.' });
    if (per('decidedKills') >= 2 && ratio('decidedKills') >= 1.8) push({ id: 'sweeper', group: 'kill', pol: 0, score: sc('decidedKills', 1.8) - 0.05, ev: ev('기운 한타 킬', 'decidedKills'), main: ['기운 한타를 깔끔하게 정리하는 마무리 담당입니다.'], sub: '기운 한타 정리를 도맡는 편입니다.', also: '기운 한타 정리도 도맡는 편입니다.' });
    if (per('afterWinDeaths') >= 0.8 && ratio('afterWinDeaths') >= 1.8) push({ id: 'chaser', group: 'survival', pol: -1, score: sc('afterWinDeaths', 1.8), ev: ev('이긴 한타에서 사망', 'afterWinDeaths'), main: ['이긴 한타에서도 끝까지 추격하다 쓰러지는 일이 잦습니다.'], sub: '추격 욕심이 조금 많은 편입니다.', also: '추격 욕심도 조금 많은 편입니다.' });
  }

  // 영웅별 특기와 재밌는 기록
  const ana = s.heroes.get('아나');
  if (ana?.games >= 3 && ana.sleeps / ana.games >= 2) {
    const x = (ana.sleeps / ana.games).toFixed(1);
    push({ id: 'ana', group: 'fun', pol: 1, score: 0.45, ev: `아나 수면총 한 판 평균 ${x}명`, main: [opener.hero === '아나' ? `수면총으로 한 판 평균 ${x}명을 재우는 마취 전문가입니다.` : `아나의 수면총으로 한 판 평균 ${x}명을 재우는 마취 전문가입니다.`], sub: `아나 수면총 실력은 확실합니다.`, also: `아나 수면총 실력도 수준급입니다.` });
  }
  const mercy = s.heroes.get('메르시');
  if (mercy?.games >= 3 && mercy.rez / mercy.games >= 1.5) {
    const x = (mercy.rez / mercy.games).toFixed(1);
    push({ id: 'mercy', group: 'fun', pol: 1, score: 0.4, ev: `메르시 부활 한 판 평균 ${x}번`, main: [opener.hero === '메르시' ? `한 판 평균 ${x}번 부활을 성공시키는 수호천사입니다.` : `메르시로 한 판 평균 ${x}번 부활을 성공시키는 수호천사입니다.`], sub: '부활 타이밍은 확실합니다.', also: '부활 타이밍도 확실합니다.' });
  }
  const perGame = (x) => x / Math.max(1, s.games);
  if (s.games >= 4 && perGame(s.fun.envKills) >= 0.5) push({ id: 'boop', group: 'fun', pol: 1, score: 0.3, ev: `낙사 처치 ${s.fun.envKills}번`, main: ['상대를 낭떠러지로 배웅하는 데 일가견이 있습니다.', '지형을 무기처럼 쓰는 낙사 전문가입니다.'], sub: '낙사 배웅에는 일가견이 있습니다.', also: '낙사 배웅에도 일가견이 있습니다.' });
  if (s.games >= 4 && perGame(s.fun.envDeaths) >= 0.5) push({ id: 'fall', group: 'fall', pol: -1, score: 0.28, ev: `낙사 ${s.fun.envDeaths}번`, main: ['지형과 유독 친해 낙사가 잦은 편입니다.'], sub: '낙사가 유독 잦은 편입니다.', also: '낙사도 유독 잦은 편입니다.' });
  if (s.ults >= 8 && s.fun.ultDeaths / s.ults >= 0.25) push({ id: 'ult-death', group: 'ult', pol: -1, score: 0.25, ev: `궁 ${s.ults}번 중 ${s.fun.ultDeaths}번 쓰고 바로 사망`, main: ['궁극기를 쓰고 함께 쓰러지는 일이 잦은 편입니다.'], sub: '궁극기를 쓰고 바로 쓰러지는 일이 종종 있습니다.', also: '궁극기를 쓰고 바로 쓰러지는 일도 종종 있습니다.' });

  return compose(seed, opener, t);
}

/** 롤 플레이어 한 줄 소개. 같은 라인 서버 평균과 비교한다. champName(id) → 이름 */
export function lolPlayerBlurb(s, stats = {}, champName = (id) => String(id)) {
  const seed = s.puuid;
  if (s.games < 3) return { text: PENDING, evidence: [], pending: true };
  const champs = [...s.champions.entries()].sort((a, b) => b[1].games - a[1].games);
  const posRows = [...s.positions.entries()].sort((a, b) => b[1].games - a[1].games);
  const posGames = posRows.reduce((a, [, r]) => a + r.games, 0);
  const mainPos = posRows[0]?.[0] || null;
  const top = champs[0];
  let opener;
  if (top && s.games >= 5 && top[1].games / s.games >= 0.5) opener = { plain: `${champName(top[0])} 한 우물만 파는 장인으로,` };
  else if (s.games >= 6 && posRows.length >= 3 && posRows[0][1].games / posGames < 0.4) opener = { plain: '라인을 가리지 않고 빈자리를 채우며,' };
  else if (s.games >= 6 && champs.length >= 10 && top[1].games / s.games < 0.2) opener = { plain: '다양한 챔피언을 두루 다루며,' };
  else if (LOL_POS_NOUN[mainPos]) opener = roleOpener(LOL_POS_NOUN[mainPos], seed);
  else opener = { plain: '여러 챔피언을 오가며,' };

  const t = [...metaTraits(s)];
  const push = (x) => t.push(x);
  const base = stats.baseline || new Map();
  const mine = { deaths: 0, kp: 0, csm: 0, dpm: 0, vpm: 0 };
  const exp = { deaths: 0, kp: 0, csm: 0, dpm: 0, vpm: 0 };
  let games = 0;
  for (const [pos, tot] of s.style || []) {
    const b = base.get(pos);
    if (!b) continue;
    games += tot.games;
    for (const k of Object.keys(mine)) {
      mine[k] += tot[k];
      exp[k] += b[k] * tot.games;
    }
  }
  if (games >= 3) {
    const r = (k) => (exp[k] > 0 ? mine[k] / exp[k] : 1);
    const avg = (k) => mine[k] / games;
    const up = (k, w = 1) => Math.min(0.5, (r(k) - 1) * w);
    const down = (k, w = 1) => Math.min(0.5, (1 - r(k)) * w);
    const support = mainPos === 'UTILITY';
    if (r('deaths') >= 1.2) {
      push({
        id: 'deaths-high', group: 'survival', pol: -1, score: up('deaths', 0.6), ev: `한 판 평균 데스 ${avg('deaths').toFixed(1)} (같은 라인 평균 ${(exp.deaths / games).toFixed(1)})`,
        main: ['과감한 플레이를 즐기는 만큼 데스도 많은 편입니다.', '몸을 사리지 않는 공격적인 성향이라 쓰러지는 일이 잦습니다.'],
        contrast: support ? ['앞장서서 싸움을 거는 편이라 데스가 많습니다.'] : null,
        sub: '데스 관리는 조금 아쉬운 편입니다.', also: '데스도 많은 편입니다.',
      });
    }
    if (r('deaths') <= 0.8) {
      push({ id: 'deaths-low', group: 'survival', pol: 1, score: down('deaths', 0.8), ev: `한 판 평균 데스 ${avg('deaths').toFixed(1)} (같은 라인 평균 ${(exp.deaths / games).toFixed(1)})`, main: ['좀처럼 죽지 않는 안정적인 운영이 강점입니다.', '무리하지 않고 살아남는 노련함이 돋보입니다.'], sub: '좀처럼 죽지 않는 안정감은 확실한 강점입니다.', also: '데스 관리도 깔끔합니다.' });
    }
    if (avg('kp') >= 0.55 && r('kp') >= 1.1) {
      push({ id: 'kp-high', group: 'fight', pol: 1, score: up('kp', 1.2), ev: `평균 킬 관여 ${Math.round(avg('kp') * 100)}%`, main: ['팀 싸움마다 빠지지 않고 합류하는 한타형 플레이어입니다.', '어느 싸움에나 얼굴을 비추는 참여형 플레이어입니다.'], sub: '팀 싸움 합류만큼은 확실합니다.', also: '팀 싸움 합류도 빠른 편입니다.' });
    }
    if (r('kp') <= 0.85) {
      push({ id: 'kp-low', group: 'fight', pol: 0, score: down('kp', 0.8), ev: `평균 킬 관여 ${Math.round(avg('kp') * 100)}%`, main: ['팀 싸움보다는 자기 라인에 집중하는 성향입니다.'], sub: '팀 싸움보다는 라인에 집중하는 편입니다.', also: '팀 싸움보다는 라인에 집중하는 편이기도 합니다.' });
    }
    if (!support && r('csm') >= 1.1) {
      push({ id: 'cs-high', group: 'farm', pol: 1, score: up('csm', 1), ev: `분당 CS ${avg('csm').toFixed(1)}`, main: ['탄탄한 파밍으로 성장을 챙기는 스타일입니다.', 'CS를 꼼꼼히 챙기는 성장형 플레이어입니다.'], sub: 'CS 관리만큼은 탄탄합니다.', also: 'CS 관리도 탄탄합니다.' });
    }
    if (!support && r('csm') <= 0.85) {
      push({ id: 'cs-low', group: 'farm', pol: 0, score: down('csm', 0.7), ev: `분당 CS ${avg('csm').toFixed(1)}`, main: ['파밍보다는 교전에 무게를 두는 편입니다.'], sub: 'CS보다는 교전에 무게를 두는 편입니다.', also: 'CS보다는 교전에 무게를 두는 편입니다.' });
    }
    if (r('dpm') >= 1.15) {
      push({ id: 'dmg-high', group: 'damage', pol: 1, score: up('dpm', 1), ev: `분당 피해량 ${n(avg('dpm'))}`, main: ['높은 딜 기여로 싸움을 이끄는 화력형입니다.', '챔피언 딜로 존재감을 증명하는 스타일입니다.'], contrast: support ? ['딜 기여가 상당한 공격형 서포터입니다.'] : null, sub: '딜 기여만큼은 확실합니다.', also: '딜 기여도 높은 편입니다.' });
    }
    if (r('dpm') <= 0.82) {
      push({ id: 'dmg-low', group: 'damage', pol: -1, score: down('dpm', 0.9), ev: `분당 피해량 ${n(avg('dpm'))}`, main: ['딜 기여는 아직 아쉬운 편입니다.'], sub: '딜 기여는 조금 아쉬운 편입니다.', also: '딜 기여도 조금 아쉬운 편입니다.' });
    }
    if (r('vpm') >= 1.2) {
      push({ id: 'vision-high', group: 'vision', pol: 1, score: up('vpm', 0.6), ev: `분당 시야 점수 ${avg('vpm').toFixed(2)}`, main: ['시야 관리에 공을 들이는 꼼꼼한 스타일입니다.', '맵 곳곳을 밝히는 시야 장인입니다.'], sub: '시야 관리만큼은 꼼꼼합니다.', also: '시야 관리도 꼼꼼한 편입니다.' });
    }
    if (r('vpm') <= 0.75) {
      push({ id: 'vision-low', group: 'vision', pol: -1, score: down('vpm', 0.6), ev: `분당 시야 점수 ${avg('vpm').toFixed(2)}`, main: ['시야 관리는 조금 아쉬운 편입니다.'], sub: '시야 관리는 조금 아쉬운 편입니다.', also: '시야 관리도 조금 아쉬운 편입니다.' });
    }
  }
  if (s.pentas >= 1) push({ id: 'penta', group: 'fun', pol: 1, score: 0.35, ev: `펜타킬 ${s.pentas}번`, main: [`펜타킬 ${s.pentas}번의 기록을 가진 해결사입니다.`, `펜타킬 ${s.pentas}번으로 이름을 알린 한타의 해결사입니다.`], sub: `펜타킬 기록은 ${s.pentas}번이나 됩니다.`, also: `펜타킬 기록도 ${s.pentas}번 있습니다.` });

  return compose(seed, opener, t);
}
