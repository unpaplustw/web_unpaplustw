import { TILES, PORTS, SATELLITES, COMPANY, TRAVEL, TOUR } from './data.js';
import { loadAplus, loadPorts, loadCharity, loadOverseas } from './content.js';
import { initMember } from './member.js';

const $ = (selector) => document.querySelector(selector);
const SCENE_TIMEOUT_MS = 15000;
const TOUR_KEY = 'aplus-island-tour-seen';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const clickable = TILES.filter((tile) => tile.status !== 'reserved');
let island = null;
let aplus = null;
let ports = null;
let charity = null;
let overseas = null;
let contentError = false;
let activeId = null;

/* ---------- 文字清單 ---------- */

function listGroup(title, items) {
  const section = el('section', 'list-group');
  section.append(el('h2', '', title));
  const ul = el('ul');
  for (const node of items) {
    const li = el('li');
    li.append(node);
    ul.append(li);
  }
  section.append(ul);
  return section;
}

function listButton(text, kind, id) {
  const button = el('button', 'list-item', text);
  button.type = 'button';
  button.dataset.id = id;
  button.addEventListener('click', () => {
    setDrawer(false);
    pick(kind, id);
  });
  return button;
}

function listLink(sat) {
  const link = el('a', 'list-item', sat.name);
  link.href = sat.link;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function buildList() {
  const home = clickable.filter((tile) => tile.status === 'full');
  const land = clickable.filter((tile) => tile.status === 'empty');
  $('#list-body').append(
    listGroup('APLUS城', home.map((tile) => listButton(tile.name, 'tile', tile.id))),
    listGroup('功能區', land.map((tile) => listButton(tile.name, 'tile', tile.id))),
    listGroup('綠佳利島（公司）', [listButton(COMPANY.name, 'company', COMPANY.id), ...COMPANY.buildings.map((b) => listButton(b.name, 'company', b.id))]),
    listGroup('獎勵旅遊島', [listButton(TRAVEL.name, 'travel', TRAVEL.id), ...TRAVEL.points.map((p) => listButton(p.name, 'travel', p.id))]),

    ...(SATELLITES.length ? [listGroup('衛星', SATELLITES.map(listLink))] : []),
  );
}

function setDrawer(open) {
  $('#list').classList.toggle('is-open', open);
  $('#list-toggle').setAttribute('aria-expanded', String(open));
}

/* ---------- 卡片 ---------- */

function openCard(node, wide) {
  const card = $('#card');
  const body = $('#card-body');
  body.replaceChildren(node);
  body.scrollTop = 0;
  card.classList.toggle('is-wide', wide);
  card.hidden = false;
  $('#card-close').focus({ preventScroll: true });
  syncInset();
}

function closeCard() {
  $('#card').hidden = true;
  activeId = null;
  markActive();
  island?.select(null);
  syncInset();
}

function syncInset() {
  if (!island) return;
  const card = $('#card');
  if (card.hidden) {
    island.setInset(0, 0);
    return;
  }
  const rect = card.getBoundingClientRect();
  if (window.matchMedia('(min-width: 900px)').matches) island.setInset(rect.width + 24, 0);
  else island.setInset(0, Math.min(rect.height, window.innerHeight * 0.5));
}

function markActive() {
  document.querySelectorAll('.list-item[data-id]').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.id === activeId);
  });
}

// 榮譽獎盃（2026-12-09；12-10 改版 Randoph：「點進去後會有預留徽章，點擊徽章最上面會寫得到的理由，另外有多少人得到」）
function badgeCard(tile) {
  const wrap = el('div', 'simple');
  wrap.append(el('h2', 'card-title', tile.name));
  if (tile.hook) wrap.append(el('p', 'card-hook', tile.hook));
  const top = el('div', 'bd-top'), grid = el('div', 'bd-grid');
  top.append(el('p', 'simple-line', '載入中…'));
  wrap.append(top, grid);
  const show = (b, btn) => {
    grid.querySelectorAll('.bd-cell').forEach((c) => c.classList.toggle('on', c === btn));
    const img = el('img', 'bd-img'); img.src = b.img; img.alt = '';
    const txt = el('div', 'bd-txt');
    txt.append(el('b', '', b.name));
    txt.append(el('p', 'bd-count', b.count === null ? '還沒開放' : `已有 ${b.count} 人得到`));
    txt.append(el('p', 'bd-why', b.count === null ? b.how : '得到的理由：' + b.how));
    top.replaceChildren(img, txt);
  };
  fetch('/island/data/badges.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
    const list = d.badges.slice();
    while (list.length < (d.slots || list.length)) list.push({ name: '預留徽章', img: '/members/badges/locked.svg?v=20261210', how: '這枚徽章還在準備中，敬請期待。', count: null });
    list.forEach((b, i) => {
      const btn = el('button', 'bd-cell' + (b.count === null ? ' lock' : '')); btn.type = 'button'; btn.setAttribute('aria-label', b.name);
      const img = el('img', ''); img.src = b.img; img.alt = '';
      btn.append(img); btn.addEventListener('click', () => show(b, btn)); grid.append(btn);
      if (i === 0) show(b, btn);
    });
  }).catch(() => { top.replaceChildren(el('p', 'simple-line', '徽章載入失敗，請稍後再試。')); });
  return wrap;
}

function simpleCard(tile) {
  const wrap = el('div', 'simple');
  wrap.append(el('h2', 'card-title', tile.name));
  if (tile.hook) wrap.append(el('p', 'card-hook', tile.hook));
  if (tile.line) wrap.append(el('p', 'simple-line', tile.line));
  const links = tile.links || [{ label: tile.cta || '前往', href: tile.link }];
  const row = el('div', 'card-buttons');
  for (const { label, href } of links) {
    const button = el('a', 'button', label);
    button.href = href;
    button.target = '_blank';
    button.rel = 'noopener';
    row.append(button);
  }
  wrap.append(row);
  return wrap;
}

function portCard(port) {
  const wrap = el('div', 'simple');
  const data = ports?.[port.id];
  if (!data) {
    wrap.append(el('h2', 'card-title', port.name), el('p', 'simple-line', '資料載入失敗，請重新整理。'));
    return wrap;
  }
  wrap.append(el('h2', 'card-title', data.title));
  const dl = el('dl', 'port');
  dl.append(el('dt', '', data.addressLabel));
  for (const line of data.address) dl.append(el('dd', '', line));
  dl.append(el('dt', '', data.hoursLabel));
  for (const line of data.hours) dl.append(el('dd', '', line));
  wrap.append(dl);
  for (const line of data.notes) wrap.append(el('p', 'note', line));
  return wrap;
}

// 獎勵旅遊島：島本身＝兩顆大按鈕；「即將出發」「已出發」＝航班看板，一趟一列（細節在獨立頁面 /travel/）
function travelCard(id) {
  const wrap = el('div', 'simple');
  if (id === TRAVEL.id) {
    wrap.append(el('h2', 'card-title', TRAVEL.name), el('p', 'card-hook', TRAVEL.hook), el('p', 'simple-line', TRAVEL.line));
    const row = el('div', 'card-buttons travel-buttons');
    for (const p of TRAVEL.points) {
      const button = el('button', 'button', p.name);
      button.type = 'button';
      button.addEventListener('click', () => pick('travel', p.id));
      row.append(button);
    }
    wrap.append(row);
    return wrap;
  }
  const point = TRAVEL.points.find((p) => p.id === id);
  wrap.append(el('h2', 'card-title', point.name), el('p', 'card-hook', point.hook));
  // 有 id 的那一列（即將出發）整列是連結，點進獨立頁面；沒有 id 的（已出發）不能點
  const board = el('div', 'board');
  const head = el('div', 'board-head');
  head.append(el('span', 'board-code', point.trips ? 'DEPARTURES' : 'DEPARTED'), el('span', '', '時間・目的地・狀態'));
  board.append(head);
  for (const trip of point.trips || point.past) {
    const row = el(trip.id ? 'a' : 'div', 'flight');
    if (trip.id) row.href = `/travel/?t=${trip.id}`;
    const main = el('div', 'flight-main');
    main.append(el('span', 'flight-when', trip.when), el('strong', 'flight-where', trip.where), el('span', 'flight-name', trip.name));
    if (trip.note) main.append(el('span', 'flight-note', trip.note));
    const side = el('div', 'flight-side');
    side.append(el('span', trip.open ? 'flight-status is-open' : 'flight-status', trip.badge || '已出發'));
    if (trip.id) side.append(el('span', 'flight-go', '看細節 ›'));
    row.append(main, side);
    board.append(row);
  }
  wrap.append(board);
  return wrap;
}

// 公司總部：官網按鈕＋各地區沙龍（重用 portCard）＋海外據點
function hqCard(b) {
  const wrap = simpleCard(b);
  wrap.append(el('h3', 'section-title', '地區沙龍'));
  for (const port of PORTS) wrap.append(portCard(port));
  if (overseas) {
    wrap.append(el('h3', 'section-title', overseas.title));
    for (const line of overseas.lines) wrap.append(el('p', 'prose', line));
  }
  return wrap;
}

function personBlock(person) {
  const block = el('article', 'person');
  if (person.tag) block.append(el('p', 'person-tag', person.tag));
  block.append(el('h4', 'person-name', person.name));
  const ul = el('ul', 'person-titles');
  for (const title of person.titles) ul.append(el('li', '', title));
  block.append(ul);
  if (person.motto) block.append(el('p', 'person-motto', person.motto));
  return block;
}

function originPanel(data) {
  const panel = el('div');
  for (const motto of data.mottos) panel.append(el('p', 'motto', motto));
  panel.append(el('h3', 'section-title', data.originTitle));
  for (const line of data.origin) panel.append(el('p', 'prose', line));
  return panel;
}

function leadersPanel(data) {
  const panel = el('div');
  panel.append(
    el('h3', 'section-title', data.founderTitle), personBlock(data.founder),
    el('h3', 'section-title', data.coFounderTitle), personBlock(data.coFounder),
    ...data.leaders.map(personBlock),
  );
  return panel;
}

function charterPanel(data) {
  const panel = el('div');
  panel.append(el('h3', 'section-title', data.charterTitle));
  const ol = el('ol', 'charter');
  for (const line of data.charter) ol.append(el('li', '', line));
  panel.append(ol);
  return panel;
}

function timelinePanel(data) {
  const panel = el('div');
  panel.append(el('h3', 'section-title', data.timelineTitle));
  const list = el('div', 'timeline');
  for (const { year, events } of data.timeline) {
    const row = el('section', 'timeline-year');
    row.append(el('h4', 'timeline-label', year));
    for (const event of events) row.append(el('p', 'timeline-event', event));
    list.append(row);
  }
  panel.append(list);
  return panel;
}

function charityPanel(data) {
  const panel = el('div');
  panel.append(el('h3', 'section-title', data.title));
  for (const line of data.lines) panel.append(el(line.startsWith('支持對象') ? 'h4' : 'p', line.startsWith('支持對象') ? 'timeline-label' : 'prose', line));
  return panel;
}

function homeCard() {
  const wrap = el('div', 'home');
  if (!aplus) {
    wrap.append(el('p', 'simple-line', contentError ? '資料載入失敗，請重新整理。' : '載入中'));
    return wrap;
  }
  wrap.append(el('h2', 'card-title', aplus.title));
  const intro = TILES.find((t) => t.status === 'full');
  if (intro?.hook) wrap.append(el('p', 'card-hook', intro.hook));
  if (intro?.line) wrap.append(el('p', 'simple-line', intro.line));
  const tabs = [
    ['起源', originPanel(aplus)],
    ['領袖', leadersPanel(aplus)],
    ['典章', charterPanel(aplus)],
    ['大記事', timelinePanel(aplus)],
    ...(charity ? [['公益', charityPanel(charity)]] : []),
  ];
  const tablist = el('div', 'tabs');
  tablist.setAttribute('role', 'tablist');
  const buttons = tabs.map(([label, panel], index) => {
    const button = el('button', 'tab', label);
    button.type = 'button';
    button.setAttribute('role', 'tab');
    panel.setAttribute('role', 'tabpanel');
    panel.className = 'tab-panel';
    panel.hidden = index !== 0;
    button.setAttribute('aria-selected', String(index === 0));
    button.addEventListener('click', () => {
      tabs.forEach(([, other], i) => {
        other.hidden = i !== index;
        buttons[i].setAttribute('aria-selected', String(i === index));
      });
      $('#card-body').scrollTop = 0;
    });
    tablist.append(button);
    return button;
  });
  wrap.append(tablist, ...tabs.map(([, panel]) => panel));
  return wrap;
}

function pick(kind, id) {
  activeId = id;
  markActive();
  island?.select(id);
  if (kind === 'port') {
    openCard(portCard(PORTS.find((port) => port.id === id)), false);
    return;
  }
  if (kind === 'travel') { // 獎勵旅遊島：島本身、即將出發、已出發
    openCard(travelCard(id), id !== TRAVEL.id);
    return;
  }
  if (kind === 'company') { // 綠佳利島：島本身開 /company/，建築開各自的按鈕
    const b = id === COMPANY.id ? COMPANY : COMPANY.buildings.find((item) => item.id === id);
    openCard(b.salons ? hqCard(b) : simpleCard(b), Boolean(b.salons));
    return;
  }
  const tile = TILES.find((item) => item.id === id);
  if (tile.badges) { openCard(badgeCard(tile), false); return; }
  if (tile.status === 'full') openCard(homeCard(), true);
  else openCard(simpleCard(tile), false);
}

/* ---------- 第一次進站導覽 ---------- */

function tourSeen() {
  try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; }
}

function rememberTour() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* 無痕模式：下次再顯示 */ }
}

function startTour() {
  if (tourSeen()) return;
  let step = 0;
  const tour = $('#tour');
  const finish = () => { tour.hidden = true; rememberTour(); };
  const show = () => {
    $('#tour-count').textContent = `${step + 1} / ${TOUR.length}`;
    $('#tour-text').textContent = TOUR[step];
    $('#tour-next').textContent = step === TOUR.length - 1 ? '開始' : '下一步';
  };
  $('#tour-skip').addEventListener('click', finish);
  $('#tour-next').addEventListener('click', () => {
    step += 1;
    if (step >= TOUR.length) finish();
    else show();
  });
  show();
  tour.hidden = false;
}

/* ---------- 啟動 ---------- */

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function useTextMode() {
  document.body.classList.add('no-3d');
  setDrawer(true);
  $('#stage').hidden = true;
  $('#text-mode-note').hidden = false;
}

async function startScene() {
  if (!webglAvailable()) return false;
  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('scene timeout')), SCENE_TIMEOUT_MS);
  });
  try {
    const { createIsland } = await Promise.race([import('./scene.js'), timeout]);
    island = createIsland({
      stage: $('#stage'),
      onPick: pick,
      onBackground: closeCard,
    });
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

async function start() {
  buildList();
  $('#card-close').addEventListener('click', closeCard);
  $('#list-toggle').addEventListener('click', () => {
    setDrawer(!$('#list').classList.contains('is-open'));
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#card').hidden) closeCard();
  });
  window.addEventListener('resize', syncInset);

  try {
    [aplus, ports, charity, overseas] = await Promise.all([loadAplus(), loadPorts(PORTS), loadCharity(), loadOverseas()]);
  } catch (error) {
    console.error(error);
    contentError = true;
  }
  const has3d = await startScene();
  if (!has3d) useTextMode();
  $('#loader').hidden = true;
  if (has3d) startTour();
  initMember({ openCard, el });
  initQr();
}

// 官網 QR Code：按右上角的按鈕彈出來給別人掃；按關閉、點外面、按 Esc 都會關
function initQr() {
  const pop = $('#qr-pop'), btn = $('#qr-btn'), img = $('#qr-img');
  const close = () => { pop.hidden = true; btn.focus(); };
  btn.addEventListener('click', () => { if (!img.src) img.src = '/island/qr-home.svg'; pop.hidden = false; $('#qr-close').focus(); });
  $('#qr-close').addEventListener('click', close);
  pop.addEventListener('click', (e) => { if (e.target === pop) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) close(); });
}

start();
