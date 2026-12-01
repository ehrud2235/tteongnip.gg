import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGame } from '../src/game.js';
import { josa, lolHighlights, owPlayerBlurb, lolPlayerBlurb, forDiscord } from '../src/quips.js';
import { makeLcuGame } from './helpers.js';

test('조사는 받침에 맞춘다', () => {
  assert.equal(josa('탑', '을/를'), '탑을');
  assert.equal(josa('미드', '을/를'), '미드를');
  assert.equal(josa('원딜', '이/가'), '원딜이');
  assert.equal(josa('서포터', '이/가'), '서포터가');
  assert.equal(josa('정글', '으로/로'), '정글로');
  assert.equal(josa('탑', '으로/로'), '탑으로');
});

test('롤 명장면: 펜타킬이 맨 위, 이긴 팀에서 혼자 많이 죽으면 버스 멘트', () => {
  const m = normalizeGame(makeLcuGame({ winner: 100 })).match;
  m.players[2].multikills = [3, 2, 1, 1];
  m.players[1].deaths = 12; // 블루팀(이긴 팀) 정글
  const h = lolHighlights(m);
  assert.equal(h[0].id, 'penta');
  assert.match(h[0].text, /^펜타킬! · /);
  const bus = h.find((x) => x.id === 'bus');
  assert.ok(bus, h.map((x) => x.text).join('\n'));
  assert.equal(bus.who, m.players[1]);
  assert.match(bus.text, /^이긴 팀 최다 데스 12 · (버스 탑승 감사합니다|승리는 팀이 했습니다|무임승차 성공|기사님께 박수를)$/);
  assert.deepEqual(lolHighlights(m).map((x) => x.text), h.map((x) => x.text));
  const d = forDiscord(h);
  assert.ok(d.length <= 4 && d.some((x) => x.id === 'bus'));
});

function owPlayer(over = {}) {
  return {
    key: 'ow:테스트', name: '테스트', games: 10, wins: 5, winRate: 50, mvp: 1, streak: 0, ults: 20,
    mainRole: 'TANK', roles: new Map([['TANK', { games: 9, wins: 5 }], ['DAMAGE', { games: 1, wins: 0 }]]),
    heroes: new Map([['라인하르트', { hero: '라인하르트', games: 4, sleeps: 0, rez: 0 }], ['윈스턴', { hero: '윈스턴', games: 3 }], ['시그마', { hero: '시그마', games: 2 }], ['겐지', { hero: '겐지', games: 1 }]]),
    history: [], fun: { envKills: 0, envDeaths: 0, ultDeaths: 0 },
    partsGames: 10, avgParts: { kills: 100, survival: 100, initiation: 100, damage: 100, healing: 100, special: 100, ult: 100 },
    fightGames: 0, fight: {},
    ...over,
  };
}

test('오버워치 한 줄 소개: 데스가 많은 탱커는 "탱커를 맡지만 무리하는" 쪽으로', () => {
  const b = owPlayerBlurb(owPlayer({ avgParts: { kills: 100, survival: 68, initiation: 104, damage: 98, healing: 100, special: 100, ult: 128 } }));
  assert.match(b.text, /탱커.*지만, /);
  assert.match(b.text, /(진입|무리|쓰러)/);
  assert.match(b.text, /그래도 궁극기 활용만큼은 확실합니다\.$/);
  assert.deepEqual(b.evidence, ['유효 생존 지수 68', '궁극기 효율 지수 128']);
  assert.equal(b.indexed, true);
  // 같은 사람이면 늘 같은 문장
  assert.equal(owPlayerBlurb(owPlayer({ avgParts: { kills: 100, survival: 68, initiation: 104, damage: 98, healing: 100, special: 100, ult: 128 } })).text, b.text);
});

test('오버워치 한 줄 소개: 판수가 적으면 파악 중, 특징이 없으면 균형형, 한 영웅만 하면 장인', () => {
  assert.match(owPlayerBlurb(owPlayer({ games: 2 })).text, /파악하는 중/);
  assert.match(owPlayerBlurb(owPlayer()).text, /(균형형|고르게|묵묵히)/);
  const ana = owPlayerBlurb(owPlayer({
    mainRole: 'SUPPORT', roles: new Map([['SUPPORT', { games: 10, wins: 5 }]]),
    heroes: new Map([['아나', { hero: '아나', games: 8, sleeps: 26, rez: 0 }], ['메르시', { hero: '메르시', games: 2, rez: 1 }]]),
  }));
  assert.match(ana.text, /^아나 한 우물만 파는 장인으로, 수면총으로 한 판 평균 3\.3명을 재우는 마취 전문가입니다\./);
});

test('롤 한 줄 소개: 같은 라인 평균과 비교한다', () => {
  const s = {
    puuid: 'p1', games: 8, wins: 4, winRate: 50, mvp: 0, streak: 0, pentas: 0, history: [],
    champions: new Map([[1, { games: 3 }], [2, { games: 3 }], [3, { games: 2 }]]),
    positions: new Map([['UTILITY', { games: 8, wins: 4 }]]),
    style: new Map([['UTILITY', { games: 8, deaths: 40, kp: 5.6, csm: 8, dpm: 8 * 700, vpm: 8 * 2.4 }]]),
  };
  const stats = { baseline: new Map([['UTILITY', { deaths: 5, kp: 0.6, csm: 1, dpm: 400, vpm: 1.6 }]]) };
  const b = lolPlayerBlurb(s, stats, (id) => `챔${id}`);
  assert.match(b.text, /서포터.*지만, 딜 기여가 상당한 공격형 서포터입니다\./);
  assert.match(b.text, /시야 관리도 꼼꼼한 편입니다\.$/);
  assert.ok(b.evidence[0].startsWith('분당 피해량 700'));
});
